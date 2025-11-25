(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-ARTICLE u101)
(define-constant ERR-INVALID-VERSION u102)
(define-constant ERR-NOT-VERIFIER u200)
(define-constant ERR-ALREADY-APPROVED u201)
(define-constant ERR-AI_DETECTED u202)
(define-constant ERR-QUORUM-NOT-MET u203)
(define-constant ERR-REQUEST-NOT-FOUND u204)
(define-constant ERR-SLASH-NOT-AUTHORIZED u205)
(define-constant ERR-INVALID-MIN-APPROVALS u206)
(define-constant ERR-INVALID-ORACLE u207)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u208)
(define-constant ERR-REQUEST-ALREADY_VERIFIED u209)
(define-constant ERR-INVALID-IPFS-HASH u210)
(define-constant ERR-MAX_REQUESTS_EXCEEDED u211)
(define-constant MIN_APPROVALS_DEFAULT u3)
(define-constant MAX_VERIFIERS u5)
(define-constant REQUEST_FEE u100)

(define-data-var next-request-id uint u0)
(define-data-var max-requests uint u1000)
(define-data-var min-approvals uint MIN_APPROVALS_DEFAULT)
(define-data-var oracle-contract (optional principal) none)
(define-data-var authority-contract (optional principal) none)

(define-map VerificationRequests
  { request-id: uint }
  {
    article-id: uint,
    version-id: uint,
    proposer: principal,
    ipfs-hash: (string-ascii 46),
    verified: bool,
    approval-count: uint,
    reject-count: uint,
    verifiers-needed: uint,
    timestamp: uint,
    status: bool
  }
)

(define-map Approvals
  { request-id: uint, verifier: principal }
  bool
)

(define-map Rejects
  { request-id: uint, verifier: principal }
  bool
)

(define-map Verifiers
  principal
  {
    is-active: bool,
    stake: uint,
    joined: uint
  }
)

(define-map Slashes
  principal
  uint
)

(define-read-only (get-request (id uint))
  (map-get? VerificationRequests id)
)

(define-read-only (get-approvals (id uint))
  (map-get? Approvals { request-id: id })
)

(define-read-only (get-verifier (user principal))
  (map-get? Verifiers user)
)

(define-read-only (get-slash-count (user principal))
  (map-get? Slashes user)
)

(define-read-only (is-request-pending (id uint))
  (match (get-request id)
    req (and (get status req) (not (get verified req)))
    false
  )
)

(define-private (validate-ipfs-hash (hash (string-ascii 46)))
  (if (> (len hash) u0) (ok true) (err ERR-INVALID-IPFS-HASH))
)

(define-private (validate-min-approvals (approvals uint))
  (if (and (>= approvals u1) (<= approvals MAX_VERIFIERS))
      (ok true)
      (err ERR-INVALID-MIN-APPROVALS))
)

(define-private (validate-oracle (oracle principal))
  (if (not (is-eq oracle tx-sender)) (ok true) (err ERR-INVALID-ORACLE))
)

(define-private (validate-principal (p principal))
  (if (not (is-eq p 'SP000000000000000000002Q6VF78))
      (ok true)
      (err ERR-NOT-AUTHORIZED))
)

(define-private (is-verifier (user principal))
  (match (get-verifier user)
    v (get is-active v)
    false
  )
)

(define-private (is-ai-content (ipfs-hash (string-ascii 46)))
  (contract-call? (unwrap! (var-get oracle-contract) tx-sender) check-ai ipfs-hash)
)

(define-private (quorum-met (req { approval-count: uint, verifiers-needed: uint }))
  (>= (get approval-count req) (get verifiers-needed req))
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-principal contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-oracle-contract (oracle-principal principal))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (validate-oracle oracle-principal))
    (var-set oracle-contract (some oracle-principal))
    (ok true)
  )
)

(define-public (set-min-approvals (new-min uint))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (validate-min-approvals new-min))
    (var-set min-approvals new-min)
    (ok true)
  )
)

(define-public (register-verifier (user principal) (stake uint))
  (begin
    (asserts! (> stake u0) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (try! (contract-call? .GovernanceToken lock-tokens user stake))
    (map-set Verifiers user
      {
        is-active: true,
        stake: stake,
        joined: block-height
      }
    )
    (ok true)
  )
)

(define-public (request-verification
  (article-id uint)
  (version-id uint)
  (ipfs-hash (string-ascii 46))
)
  (let (
        (next-id (var-get next-request-id))
        (current-max (var-get max-requests))
      )
    (asserts! (< next-id current-max) (err ERR-MAX_REQUESTS_EXCEEDED))
    (try! (validate-ipfs-hash ipfs-hash))
    (asserts! (is-verifier tx-sender) (err ERR-NOT-VERIFIER))
    (asserts! (not (is-ai-content ipfs-hash)) (err ERR-AI_DETECTED))
    (try! (stx-transfer? REQUEST_FEE tx-sender (unwrap! (var-get authority-contract) tx-sender)))
    (map-set VerificationRequests next-id
      {
        article-id: article-id,
        version-id: version-id,
        proposer: tx-sender,
        ipfs-hash: ipfs-hash,
        verified: false,
        approval-count: u0,
        reject-count: u0,
        verifiers-needed: (var-get min-approvals),
        timestamp: block-height,
        status: true
      }
    )
    (var-set next-request-id (+ next-id u1))
    (print { event: "verification-requested", id: next-id })
    (ok next-id)
  )
)

(define-public (approve-request (request-id uint))
  (let (
        (req (unwrap! (map-get? VerificationRequests request-id) (err ERR-REQUEST-NOT-FOUND)))
        (approval-key { request-id: request-id, verifier: tx-sender })
      )
    (asserts! (get status req) (err ERR-REQUEST-ALREADY_VERIFIED))
    (asserts! (is-verifier tx-sender) (err ERR-NOT-VERIFIER))
    (asserts! (not (map-get? Approvals approval-key)) (err ERR-ALREADY-APPROVED))
    (map-set Approvals approval-key true)
    (let (
          (new-count (+ (get approval-count req) u1))
          (updated-req (merge req { approval-count: new-count }))
        )
      (map-set VerificationRequests request-id updated-req)
      (if (quorum-met updated-req)
          (begin
            (map-set VerificationRequests request-id (merge updated-req { verified: true, status: false }))
            (try! (contract-call? .VersionControl commit-version
              (get article-id updated-req)
              (get ipfs-hash updated-req)
              "Verified by quorum"
            ))
            (print { event: "verification-approved", id: request-id })
            (ok u1)
          )
          (ok u0)
      )
    )
  )
)

(define-public (reject-request (request-id uint))
  (let (
        (req (unwrap! (map-get? VerificationRequests request-id) (err ERR-REQUEST-NOT-FOUND)))
        (reject-key { request-id: request-id, verifier: tx-sender })
      )
    (asserts! (get status req) (err ERR-REQUEST-ALREADY_VERIFIED))
    (asserts! (is-verifier tx-sender) (err ERR-NOT-VERIFIER))
    (asserts! (not (map-get? Rejects reject-key)) (err ERR-ALREADY-APPROVED))
    (map-set Rejects reject-key true)
    (let (
          (new-count (+ (get reject-count req) u1))
          (updated-req (merge req { reject-count: new-count, status: false }))
        )
      (map-set VerificationRequests request-id updated-req)
      (map-set VerificationRequests request-id (merge updated-req { verified: false }))
      (print { event: "verification-rejected", id: request-id })
      (ok true)
    )
  )
)

(define-public (slash-verifier (target principal))
  (begin
    (asserts! (is-some (var-get authority-contract)) (err ERR-SLASH-NOT-AUTHORIZED))
    (asserts! (is-verifier tx-sender) (err ERR-NOT-VERIFIER))
    (let (
          (current-slash (unwrap-panic (get-slash-count target)))
          (new-slash (+ current-slash u1))
        )
      (map-set Slashes target new-slash)
      (try! (contract-call? .GovernanceToken slash-tokens target u100))
      (ok new-slash)
    )
  )
)

(define-public (get-pending-count)
  (ok (var-get next-request-id))
)

(define-public (cancel-request (request-id uint))
  (let ((req (unwrap! (map-get? VerificationRequests request-id) (err ERR-REQUEST-NOT-FOUND))))
    (asserts! (is-eq (get proposer req) tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (get status req) (err ERR-REQUEST-ALREADY_VERIFIED))
    (map-set VerificationRequests request-id (merge req { status: false }))
    (ok true)
  )
)

(define-trait verification-trait
  (
    (request-verification (uint uint (string-ascii 46)) (response uint uint))
    (approve-request (uint) (response uint uint))
    (reject-request (uint) (response bool uint))
    (slash-verifier (principal) (response uint uint))
  )
)