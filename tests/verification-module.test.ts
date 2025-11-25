import { describe, it, expect, beforeEach } from "vitest";
import { 
  stringAsciiCV, 
  uintCV, 
  principalCV, 
  noneCV, 
  someCV,
  responseOkCV,
  responseErrorCV,
  ClarityValue,
  cvToValue
} from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_ARTICLE = 101;
const ERR_NOT_VERIFIER = 200;
const ERR_ALREADY_APPROVED = 201;
const ERR_AI_DETECTED = 202;
const ERR_QUORUM_NOT_MET = 203;
const ERR_REQUEST_NOT_FOUND = 204;
const ERR_SLASH_NOT_AUTHORIZED = 205;
const ERR_INVALID_MIN_APPROVALS = 206;
const ERR_INVALID_ORACLE = 207;
const ERR_AUTHORITY_NOT_VERIFIED = 208;
const ERR_REQUEST_ALREADY_VERIFIED = 209;
const ERR_INVALID_IPFS_HASH = 210;
const ERR_MAX_REQUESTS_EXCEEDED = 211;

interface VerificationRequest {
  articleId: number;
  versionId: number;
  proposer: string;
  ipfsHash: string;
  verified: boolean;
  approvalCount: number;
  rejectCount: number;
  verifiersNeeded: number;
  timestamp: number;
  status: boolean;
}

interface Verifier {
  isActive: boolean;
  stake: number;
  joined: number;
}

interface Slash {
  count: number;
}

type Result<T> = {
  ok: boolean;
  value: T | number;
};

class VerificationModuleMock {
  state: {
    nextRequestId: number;
    maxRequests: number;
    minApprovals: number;
    oracleContract: string | null;
    authorityContract: string | null;
    requests: Map<number, VerificationRequest>;
    approvals: Map<string, boolean>;
    rejects: Map<string, boolean>;
    verifiers: Map<string, Verifier>;
    slashes: Map<string, number>;
    stxTransfers: Array<{ amount: number; from: string; to: string }>;
  } = {
    nextRequestId: 0,
    maxRequests: 1000,
    minApprovals: 3,
    oracleContract: null,
    authorityContract: null,
    requests: new Map(),
    approvals: new Map(),
    rejects: new Map(),
    verifiers: new Map(),
    slashes: new Map(),
    stxTransfers: [],
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextRequestId: 0,
      maxRequests: 1000,
      minApprovals: 3,
      oracleContract: null,
      authorityContract: null,
      requests: new Map(),
      approvals: new Map(),
      rejects: new Map(),
      verifiers: new Map(),
      slashes: new Map(),
      stxTransfers: [],
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setOracleContract(oraclePrincipal: string): Result<boolean> {
    if (!this.state.authorityContract) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    if (oraclePrincipal === this.caller) {
      return { ok: false, value: ERR_INVALID_ORACLE };
    }
    this.state.oracleContract = oraclePrincipal;
    return { ok: true, value: true };
  }

  setMinApprovals(newMin: number): Result<boolean> {
    if (!this.state.authorityContract) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    if (newMin < 1 || newMin > 5) {
      return { ok: false, value: ERR_INVALID_MIN_APPROVALS };
    }
    this.state.minApprovals = newMin;
    return { ok: true, value: true };
  }

  registerVerifier(user: string, stake: number): Result<boolean> {
    if (stake <= 0) {
      return { ok: false, value: ERR_NOT_AUTHORIZED };
    }
    if (!this.state.authorityContract) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.verifiers.set(user, { isActive: true, stake, joined: this.blockHeight });
    return { ok: true, value: true };
  }

  isAiContent(ipfsHash: string): boolean {
    return ipfsHash.includes("fake-ai");
  }

  requestVerification(articleId: number, versionId: number, ipfsHash: string): Result<number> {
    if (this.state.nextRequestId >= this.state.maxRequests) {
      return { ok: false, value: ERR_MAX_REQUESTS_EXCEEDED };
    }
    if (ipfsHash.length === 0) {
      return { ok: false, value: ERR_INVALID_IPFS_HASH };
    }
    if (!this.state.verifiers.has(this.caller)) {
      return { ok: false, value: ERR_NOT_VERIFIER };
    }
    if (this.isAiContent(ipfsHash)) {
      return { ok: false, value: ERR_AI_DETECTED };
    }
    if (!this.state.authorityContract) {
      return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };
    }
    this.state.stxTransfers.push({ amount: 100, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextRequestId;
    const req: VerificationRequest = {
      articleId,
      versionId,
      proposer: this.caller,
      ipfsHash,
      verified: false,
      approvalCount: 0,
      rejectCount: 0,
      verifiersNeeded: this.state.minApprovals,
      timestamp: this.blockHeight,
      status: true,
    };
    this.state.requests.set(id, req);
    this.state.nextRequestId++;
    return { ok: true, value: id };
  }

  approveRequest(requestId: number): Result<number> {
    const req = this.state.requests.get(requestId);
    if (!req) {
      return { ok: false, value: ERR_REQUEST_NOT_FOUND };
    }
    if (!req.status) {
      return { ok: false, value: ERR_REQUEST_ALREADY_VERIFIED };
    }
    if (!this.state.verifiers.has(this.caller)) {
      return { ok: false, value: ERR_NOT_VERIFIER };
    }
    const key = `${requestId}-${this.caller}`;
    if (this.state.approvals.has(key)) {
      return { ok: false, value: ERR_ALREADY_APPROVED };
    }
    this.state.approvals.set(key, true);
    req.approvalCount++;
    this.state.requests.set(requestId, req);
    if (req.approvalCount >= req.verifiersNeeded) {
      req.verified = true;
      req.status = false;
      return { ok: true, value: 1 };
    }
    return { ok: true, value: 0 };
  }

  rejectRequest(requestId: number): Result<boolean> {
    const req = this.state.requests.get(requestId);
    if (!req) {
      return { ok: false, value: ERR_REQUEST_NOT_FOUND };
    }
    if (!req.status) {
      return { ok: false, value: ERR_REQUEST_ALREADY_VERIFIED };
    }
    if (!this.state.verifiers.has(this.caller)) {
      return { ok: false, value: ERR_NOT_VERIFIER };
    }
    const key = `${requestId}-${this.caller}`;
    if (this.state.rejects.has(key)) {
      return { ok: false, value: ERR_ALREADY_APPROVED };
    }
    this.state.rejects.set(key, true);
    req.rejectCount++;
    req.status = false;
    req.verified = false;
    this.state.requests.set(requestId, req);
    return { ok: true, value: true };
  }

  slashVerifier(target: string): Result<number> {
    if (!this.state.authorityContract || !this.state.verifiers.has(this.caller)) {
      return { ok: false, value: ERR_SLASH_NOT_AUTHORIZED };
    }
    let count = this.state.slashes.get(target) || 0;
    count++;
    this.state.slashes.set(target, count);
    return { ok: true, value: count };
  }

  getRequest(id: number): VerificationRequest | null {
    return this.state.requests.get(id) || null;
  }

  getVerifier(user: string): Verifier | null {
    return this.state.verifiers.get(user) || null;
  }

  getPendingCount(): Result<number> {
    return { ok: true, value: this.state.nextRequestId };
  }
}

describe("VerificationModule", () => {
  let contract: VerificationModuleMock;

  beforeEach(() => {
    contract = new VerificationModuleMock();
    contract.reset();
  });

  it("sets authority contract successfully", () => {
    const result = contract.setAuthorityContract("ST2TEST");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.authorityContract).toBe("ST2TEST");
  });

  it("rejects invalid authority contract", () => {
    const result = contract.setAuthorityContract("SP000000000000000000002Q6VF78");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("sets oracle contract successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setOracleContract("ST3ORACLE");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.oracleContract).toBe("ST3ORACLE");
  });

  it("rejects oracle set without authority", () => {
    const result = contract.setOracleContract("ST3ORACLE");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("registers verifier successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.registerVerifier("ST1VERIFIER", 1000);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const verifier = contract.getVerifier("ST1VERIFIER");
    expect(verifier?.isActive).toBe(true);
    expect(verifier?.stake).toBe(1000);
  });

  it("rejects verifier registration without stake", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.registerVerifier("ST1VERIFIER", 0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("requests verification successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    const result = contract.requestVerification(1, 1, "QmValidHash12345678901234567890");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    expect(contract.state.stxTransfers).toEqual([{ amount: 100, from: "ST1TEST", to: "ST2TEST" }]);
    const req = contract.getRequest(0);
    expect(req?.ipfsHash).toBe("QmValidHash12345678901234567890");
    expect(req?.verifiersNeeded).toBe(3);
  });

  it("rejects AI-detected content", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    const result = contract.requestVerification(1, 1, "fake-ai-content");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AI_DETECTED);
  });

  it("rejects request without verifier registration", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.requestVerification(1, 1, "QmValidHash");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_VERIFIER);
  });

  it("approves request and meets quorum", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    contract.registerVerifier("ST2VER", 1000);
    contract.registerVerifier("ST3VER", 1000);
    contract.requestVerification(1, 1, "QmValid");
    contract.caller = "ST2VER";
    contract.approveRequest(0);
    contract.caller = "ST3VER";
    contract.approveRequest(0);
    contract.caller = "ST1TEST";
    const result = contract.approveRequest(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    const req = contract.getRequest(0);
    expect(req?.verified).toBe(true);
    expect(req?.status).toBe(false);
  });

  it("rejects duplicate approval", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    contract.requestVerification(1, 1, "QmValid");
    contract.approveRequest(0);
    const result = contract.approveRequest(0);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_ALREADY_APPROVED);
  });

  it("rejects approval without quorum", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    contract.requestVerification(1, 1, "QmValid");
    const result = contract.approveRequest(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
  });

  it("rejects request successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    contract.requestVerification(1, 1, "QmValid");
    const result = contract.rejectRequest(0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const req = contract.getRequest(0);
    expect(req?.verified).toBe(false);
    expect(req?.status).toBe(false);
  });

  it("slashes verifier successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    contract.registerVerifier("ST2BAD", 1000);
    contract.caller = "ST1TEST";
    const result = contract.slashVerifier("ST2BAD");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    expect(contract.state.slashes.get("ST2BAD")).toBe(1);
  });

  it("rejects slash without authority", () => {
    contract.registerVerifier("ST1TEST", 1000);
    const result = contract.slashVerifier("ST2BAD");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_SLASH_NOT_AUTHORIZED);
  });

  it("returns pending count correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.registerVerifier("ST1TEST", 1000);
    contract.requestVerification(1, 1, "Qm1");
    contract.requestVerification(2, 2, "Qm2");
    const result = contract.getPendingCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });
});