;; version-control.clar

(define-constant ERR-NOT-AUTHORIZED u100)
(define-constant ERR-INVALID-ARTICLE u101)
(define-constant ERR-INVALID-VERSION u102)
(define-constant ERR-INVALID-IPFS-HASH u103)
(define-constant ERR-INVALID-CHANGES u104)
(define-constant ERR-INVALID-PARENT u105)
(define-constant ERR-VERSION-ALREADY-EXISTS u106)
(define-constant ERR-NO-PARENT-FOR-INITIAL u107)
(define-constant ERR-BRANCH-NOT-FOUND u108)
(define-constant ERR-INVALID-BRANCH-NAME u109)
(define-constant ERR-MERGE-CONFLICT u110)
(define-constant ERR-INVALID-TIMESTAMP u111)
(define-constant ERR-AUTHORITY-NOT-VERIFIED u112)
(define-constant ERR-INVALID-DIFF u113)
(define-constant ERR-MAX-VERSIONS-EXCEEDED u114)
(define-constant ERR-INVALID-METADATA u115)
(define-constant ERR-ACCESS-DENIED u116)
(define-constant ERR-INVALID-STATUS u117)
(define-constant ERR-INVALID-EDITOR u118)
(define-constant ERR-INVALID-HASH-LENGTH u119)
(define-constant ERR-INVALID-MERGE-SOURCE u120)

(define-data-var next-version-id uint u0)
(define-data-var max-versions uint u10000)
(define-data-var authority-contract (optional principal) none)
(define-data-var version-fee uint u10)

(define-map versions
  { article-id: uint, version-id: uint }
  {
    parent-id: (optional uint),
    branch-name: (string-ascii 50),
    ipfs-hash: (string-ascii 46),
    timestamp: uint,
    editor: principal,
    changes: (string-ascii 1000),
    metadata: (string-ascii 500),
    status: bool
  }
)

(define-map version-hashes
  { article-id: uint, version-id: uint }
  (buff 32)
)

(define-map branches
  { article-id: uint, branch-name: (string-ascii 50) }
  uint
)

(define-map merges
  { article-id: uint, version-id: uint }
  { source-version: uint, merged-at: uint }
)

(define-read-only (get-version (article-id uint) (version-id uint))
  (map-get? versions { article-id: article-id, version-id: version-id })
)

(define-read-only (get-version-hash (article-id uint) (version-id uint))
  (map-get? version-hashes { article-id: article-id, version-id: version-id })
)

(define-read-only (get-branch-head (article-id uint) (branch-name (string-ascii 50)))
  (map-get? branches { article-id: article-id, branch-name: branch-name })
)

(define-read-only (get-merge-info (article-id uint) (version-id uint))
  (map-get? merges { article-id: article-id, version-id: version-id })
)

(define-read-only (get-version-history (article-id uint) (version-id uint))
  (let ((version (map-get? versions { article-id: article-id, version-id: version-id })))
    (match version
      v
        (ok (some v))
      (ok none)
    )
  )
)

(define-private (validate-ipfs-hash (hash (string-ascii 46)))
  (if (and (> (len hash) u0) (<= (len hash) u46))
    (ok true)
    (err ERR-INVALID-IPFS-HASH)
  )
)

(define-private (validate-changes (changes (string-ascii 1000)))
  (if (> (len changes) u0)
    (ok true)
    (err ERR-INVALID-CHANGES)
  )
)

(define-private (validate-parent (article-id uint) (parent-id (optional uint)) (is-initial bool))
  (if is-initial
    (asserts! (is-none parent-id) (err ERR-NO-PARENT-FOR-INITIAL))
    (asserts! (is-some parent-id) (err ERR-INVALID-PARENT))
  )
  (ok true)
)

(define-private (validate-branch-name (name (string-ascii 50)))
  (if (and (> (len name) u0) (<= (len name) u50))
    (ok true)
    (err ERR-INVALID-BRANCH-NAME)
  )
)

(define-private (validate-timestamp (ts uint))
  (if (>= ts block-height)
    (ok true)
    (err ERR-INVALID-TIMESTAMP)
  )
)

(define-private (validate-metadata (meta (string-ascii 500)))
  (if (<= (len meta) u500)
    (ok true)
    (err ERR-INVALID-METADATA)
  )
)

(define-private (validate-editor (editor principal))
  (if (not (is-eq editor 'SP000000000000000000002Q6VF78))
    (ok true)
    (err ERR-INVALID-EDITOR)
  )
)

(define-private (validate-hash-length (hash (buff 32)))
  (if (is-eq (len hash) u32)
    (ok true)
    (err ERR-INVALID-HASH-LENGTH)
  )
)

(define-private (is-authorized (user principal))
  (contract-call? .user-registry is-registered user)
)

(define-private (is-valid-article (article-id uint))
  (is-some (contract-call? .news-article get-article article-id))
)

(define-private (compute-version-hash (ipfs-hash (string-ascii 46)) (changes (string-ascii 1000)))
  (hash160 (concat (as-max-len? (string-to-buff ipfs-hash) u46) (string-to-buff changes)))
)

(define-private (string-to-buff (s (string-ascii 1046)))
  (fold concat-bytes (map char-to-buff (unwrap-panic (slice? (as-max-len? s u1046) u0 u1046))) 0x)
)

(define-private (char-to-buff (c (string-ascii 1)))
  (buff 1 (unwrap-panic (string-to-uint c)))
)

(define-private (concat-bytes (a (buff 1)) (b (buff 32)))
  (concat a b)
)

(define-public (set-authority-contract (contract-principal principal))
  (begin
    (try! (validate-editor contract-principal))
    (asserts! (is-none (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set authority-contract (some contract-principal))
    (ok true)
  )
)

(define-public (set-max-versions (new-max uint))
  (begin
    (asserts! (> new-max u0) (err ERR-MAX-VERSIONS-EXCEEDED))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set max-versions new-max)
    (ok true)
  )
)

(define-public (set-version-fee (new-fee uint))
  (begin
    (asserts! (>= new-fee u0) (err ERR-INVALID-DIFF))
    (asserts! (is-some (var-get authority-contract)) (err ERR-AUTHORITY-NOT-VERIFIED))
    (var-set version-fee new-fee)
    (ok true)
  )
)

(define-public (commit-version
  (article-id uint)
  (parent-id (optional uint))
  (branch-name (string-ascii 50))
  (ipfs-hash (string-ascii 46))
  (changes (string-ascii 1000))
  (metadata (string-ascii 500))
)
  (let (
    (version-id (var-get next-version-id))
    (current-max (var-get max-versions))
    (authority (var-get authority-contract))
    (is-initial (is-eq version-id u0))
  )
    (asserts! (< version-id current-max) (err ERR-MAX-VERSIONS-EXCEEDED))
    (asserts! (is-authorized tx-sender) (err ERR-NOT-AUTHORIZED))
    (asserts! (is-valid-article article-id) (err ERR-INVALID-ARTICLE))
    (try! (validate-ipfs-hash ipfs-hash))
    (try! (validate-changes changes))
    (try! (validate-parent article-id parent-id is-initial))
    (try! (validate-branch-name branch-name))
    (try! (validate-metadata metadata))
    (let ((authority-recipient (unwrap! authority (err ERR-AUTHORITY-NOT-VERIFIED))))
      (try! (stx-transfer? (var-get version-fee) tx-sender authority-recipient))
    )
    (let ((v-hash (compute-version-hash ipfs-hash changes)))
      (try! (validate-hash-length v-hash))
      (map-set version-hashes { article-id: article-id, version-id: version-id } v-hash)
    )
    (map-set versions { article-id: article-id, version-id: version-id }
      {
        parent-id: parent-id,
        branch-name: branch-name,
        ipfs-hash: ipfs-hash,
        timestamp: block-height,
        editor: tx-sender,
        changes: changes,
        metadata: metadata,
        status: true
      }
    )
    (map-set branches { article-id: article-id, branch-name: branch-name } version-id)
    (var-set next-version-id (+ version-id u1))
    (print { event: "version-committed", article-id: article-id, version-id: version-id })
    (ok version-id)
  )
)

(define-public (merge-branches
  (article-id uint)
  (target-version uint)
  (source-version uint)
  (new-changes (string-ascii 1000))
  (new-metadata (string-ascii 500))
)
  (let (
    (target (map-get? versions { article-id: article-id, version-id: target-version }))
    (source (map-get? versions { article-id: article-id, version-id: source-version }))
  )
    (match target t
      (match source s
        (begin
          (asserts! (is-authorized tx-sender) (err ERR-NOT-AUTHORIZED))
          (try! (validate-changes new-changes))
          (try! (validate-metadata new-metadata))
          (asserts! (not (is-eq (get branch-name t) (get branch-name s))) (err ERR-INVALID-MERGE-SOURCE))
          (let ((new-version-id (var-get next-version-id)))
            (map-set versions { article-id: article-id, version-id: new-version-id }
              {
                parent-id: (some target-version),
                branch-name: (get branch-name t),
                ipfs-hash: (get ipfs-hash t),
                timestamp: block-height,
                editor: tx-sender,
                changes: new-changes,
                metadata: new-metadata,
                status: true
              }
            )
            (map-set merges { article-id: article-id, version-id: new-version-id }
              { source-version: source-version, merged-at: block-height }
            )
            (var-set next-version-id (+ new-version-id u1))
            (print { event: "branches-merged", article-id: article-id, new-version: new-version-id })
            (ok new-version-id)
          )
        )
        (err ERR-INVALID-VERSION)
      )
      (err ERR-INVALID-VERSION)
    )
  )
)

(define-public (update-version-status (article-id uint) (version-id uint) (new-status bool))
  (let ((version (map-get? versions { article-id: article-id, version-id: version-id })))
    (match version v
      (begin
        (asserts! (is-eq (get editor v) tx-sender) (err ERR-ACCESS-DENIED))
        (map-set versions { article-id: article-id, version-id: version-id }
          (merge v { status: new-status })
        )
        (print { event: "version-status-updated", article-id: article-id, version-id: version-id, status: new-status })
        (ok true)
      )
      (err ERR-INVALID-VERSION)
    )
  )
)

(define-public (get-version-count)
  (ok (var-get next-version-id))
)

(define-public (check-version-existence (article-id uint) (version-id uint))
  (ok (is-some (map-get? versions { article-id: article-id, version-id: version-id })))
)

(define-trait version-control-trait
  (
    (commit-version (uint (optional uint) (string-ascii 50) (string-ascii 46) (string-ascii 1000) (string-ascii 500)) (response uint uint))
    (get-version-history (uint uint) (response (optional { parent-id: (optional uint), branch-name: (string-ascii 50), ipfs-hash: (string-ascii 46), timestamp: uint, editor: principal, changes: (string-ascii 1000), metadata: (string-ascii 500), status: bool }) uint))
  )
)