// version-control.test.ts

import { describe, it, expect, beforeEach } from "vitest";
import { stringAsciiCV, uintCV, optionalCV, boolCV, principalCV, buffCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 100;
const ERR_INVALID_ARTICLE = 101;
const ERR_INVALID_VERSION = 102;
const ERR_INVALID_IPFS_HASH = 103;
const ERR_INVALID_CHANGES = 104;
const ERR_INVALID_PARENT = 105;
const ERR_VERSION_ALREADY_EXISTS = 106;
const ERR_NO_PARENT_FOR_INITIAL = 107;
const ERR_BRANCH_NOT_FOUND = 108;
const ERR_INVALID_BRANCH_NAME = 109;
const ERR_MERGE_CONFLICT = 110;
const ERR_INVALID_TIMESTAMP = 111;
const ERR_AUTHORITY_NOT_VERIFIED = 112;
const ERR_INVALID_DIFF = 113;
const ERR_MAX_VERSIONS_EXCEEDED = 114;
const ERR_INVALID_METADATA = 115;
const ERR_ACCESS_DENIED = 116;
const ERR_INVALID_STATUS = 117;
const ERR_INVALID_EDITOR = 118;
const ERR_INVALID_HASH_LENGTH = 119;
const ERR_INVALID_MERGE_SOURCE = 120;

interface Version {
  parentId: number | null;
  branchName: string;
  ipfsHash: string;
  timestamp: number;
  editor: string;
  changes: string;
  metadata: string;
  status: boolean;
}

interface MergeInfo {
  sourceVersion: number;
  mergedAt: number;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class VersionControlMock {
  state: {
    nextVersionId: number;
    maxVersions: number;
    authorityContract: string | null;
    versionFee: number;
    versions: Map<string, Version>;
    versionHashes: Map<string, Buffer>;
    branches: Map<string, number>;
    merges: Map<string, MergeInfo>;
  } = {
    nextVersionId: 0,
    maxVersions: 10000,
    authorityContract: null,
    versionFee: 10,
    versions: new Map(),
    versionHashes: new Map(),
    branches: new Map(),
    merges: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1TEST";
  registeredUsers: Set<string> = new Set(["ST1TEST"]);
  validArticles: Set<number> = new Set([0]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextVersionId: 0,
      maxVersions: 10000,
      authorityContract: null,
      versionFee: 10,
      versions: new Map(),
      versionHashes: new Map(),
      branches: new Map(),
      merges: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1TEST";
    this.registeredUsers = new Set(["ST1TEST"]);
    this.validArticles = new Set([0]);
    this.stxTransfers = [];
  }

  isRegistered(user: string): boolean {
    return this.registeredUsers.has(user);
  }

  isValidArticle(articleId: number): boolean {
    return this.validArticles.has(articleId);
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setMaxVersions(newMax: number): Result<boolean> {
    if (newMax <= 0) return { ok: false, value: false };
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.maxVersions = newMax;
    return { ok: true, value: true };
  }

  setVersionFee(newFee: number): Result<boolean> {
    if (newFee < 0) return { ok: false, value: false };
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.versionFee = newFee;
    return { ok: true, value: true };
  }

  commitVersion(
    articleId: number,
    parentId: number | null,
    branchName: string,
    ipfsHash: string,
    changes: string,
    metadata: string
  ): Result<number> {
    if (this.state.nextVersionId >= this.state.maxVersions) return { ok: false, value: ERR_MAX_VERSIONS_EXCEEDED };
    if (!this.isRegistered(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (!this.isValidArticle(articleId)) return { ok: false, value: ERR_INVALID_ARTICLE };
    if (ipfsHash.length === 0 || ipfsHash.length > 46) return { ok: false, value: ERR_INVALID_IPFS_HASH };
    if (changes.length === 0) return { ok: false, value: ERR_INVALID_CHANGES };
    const isInitial = this.state.nextVersionId === 0;
    if (isInitial && parentId !== null) return { ok: false, value: ERR_NO_PARENT_FOR_INITIAL };
    if (!isInitial && parentId === null) return { ok: false, value: ERR_INVALID_PARENT };
    if (branchName.length === 0 || branchName.length > 50) return { ok: false, value: ERR_INVALID_BRANCH_NAME };
    if (metadata.length > 500) return { ok: false, value: ERR_INVALID_METADATA };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.versionFee, from: this.caller, to: this.state.authorityContract });

    const key = `${articleId}-${this.state.nextVersionId}`;
    const vHash = Buffer.from(new Uint8Array(32)); // Mock hash
    if (vHash.length !== 32) return { ok: false, value: ERR_INVALID_HASH_LENGTH };
    this.state.versionHashes.set(key, vHash);

    const version: Version = {
      parentId,
      branchName,
      ipfsHash,
      timestamp: this.blockHeight,
      editor: this.caller,
      changes,
      metadata,
      status: true,
    };
    this.state.versions.set(key, version);
    this.state.branches.set(`${articleId}-${branchName}`, this.state.nextVersionId);
    const id = this.state.nextVersionId;
    this.state.nextVersionId++;
    return { ok: true, value: id };
  }

  getVersion(articleId: number, versionId: number): Version | null {
    return this.state.versions.get(`${articleId}-${versionId}`) || null;
  }

  getVersionHash(articleId: number, versionId: number): Buffer | null {
    return this.state.versionHashes.get(`${articleId}-${versionId}`) || null;
  }

  getBranchHead(articleId: number, branchName: string): number | null {
    return this.state.branches.get(`${articleId}-${branchName}`) || null;
  }

  getMergeInfo(articleId: number, versionId: number): MergeInfo | null {
    return this.state.merges.get(`${articleId}-${versionId}`) || null;
  }

  getVersionHistory(articleId: number, versionId: number): Result<Version | null> {
    return { ok: true, value: this.getVersion(articleId, versionId) };
  }

  mergeBranches(
    articleId: number,
    targetVersion: number,
    sourceVersion: number,
    newChanges: string,
    newMetadata: string
  ): Result<number> {
    const target = this.getVersion(articleId, targetVersion);
    const source = this.getVersion(articleId, sourceVersion);
    if (!target || !source) return { ok: false, value: ERR_INVALID_VERSION };
    if (!this.isRegistered(this.caller)) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newChanges.length === 0) return { ok: false, value: ERR_INVALID_CHANGES };
    if (newMetadata.length > 500) return { ok: false, value: ERR_INVALID_METADATA };
    if (target.branchName === source.branchName) return { ok: false, value: ERR_INVALID_MERGE_SOURCE };

    const newVersionId = this.state.nextVersionId;
    const key = `${articleId}-${newVersionId}`;
    const newVersion: Version = {
      parentId: targetVersion,
      branchName: target.branchName,
      ipfsHash: target.ipfsHash,
      timestamp: this.blockHeight,
      editor: this.caller,
      changes: newChanges,
      metadata: newMetadata,
      status: true,
    };
    this.state.versions.set(key, newVersion);
    this.state.merges.set(key, { sourceVersion, mergedAt: this.blockHeight });
    this.state.nextVersionId++;
    return { ok: true, value: newVersionId };
  }

  updateVersionStatus(articleId: number, versionId: number, newStatus: boolean): Result<boolean> {
    const version = this.getVersion(articleId, versionId);
    if (!version) return { ok: false, value: false };
    if (version.editor !== this.caller) return { ok: false, value: false };
    version.status = newStatus;
    this.state.versions.set(`${articleId}-${versionId}`, version);
    return { ok: true, value: true };
  }

  getVersionCount(): Result<number> {
    return { ok: true, value: this.state.nextVersionId };
  }

  checkVersionExistence(articleId: number, versionId: number): Result<boolean> {
    return { ok: true, value: !!this.getVersion(articleId, versionId) };
  }
}

describe("VersionControl", () => {
  let contract: VersionControlMock;

  beforeEach(() => {
    contract = new VersionControlMock();
    contract.reset();
  });

  it("commits initial version successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.commitVersion(0, null, "main", "QmHash", "Initial changes", "Meta");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const version = contract.getVersion(0, 0);
    expect(version?.branchName).toBe("main");
    expect(version?.ipfsHash).toBe("QmHash");
    expect(version?.changes).toBe("Initial changes");
    expect(version?.metadata).toBe("Meta");
    expect(version?.status).toBe(true);
    expect(contract.stxTransfers).toEqual([{ amount: 10, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("commits subsequent version successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash1", "Initial", "Meta1");
    const result = contract.commitVersion(0, 0, "main", "QmHash2", "Update", "Meta2");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
    const version = contract.getVersion(0, 1);
    expect(version?.parentId).toBe(0);
    expect(version?.branchName).toBe("main");
  });

  it("rejects commit without authority", () => {
    const result = contract.commitVersion(0, null, "main", "QmHash", "Changes", "Meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid IPFS hash", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.commitVersion(0, null, "main", "", "Changes", "Meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_IPFS_HASH);
  });

  it("rejects invalid changes", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.commitVersion(0, null, "main", "QmHash", "", "Meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CHANGES);
  });

  it("rejects parent for initial version", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.commitVersion(0, 0, "main", "QmHash", "Changes", "Meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NO_PARENT_FOR_INITIAL);
  });

  it("rejects no parent for subsequent version", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash1", "Initial", "Meta1");
    const result = contract.commitVersion(0, null, "main", "QmHash2", "Update", "Meta2");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PARENT);
  });

  it("merges branches successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash1", "Initial", "Meta1");
    contract.commitVersion(0, 0, "feature", "QmHash2", "Feature", "Meta2");
    const result = contract.mergeBranches(0, 0, 1, "Merged changes", "Merged meta");
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
    const merged = contract.getVersion(0, 2);
    expect(merged?.parentId).toBe(0);
    expect(merged?.branchName).toBe("main");
    expect(merged?.changes).toBe("Merged changes");
    const mergeInfo = contract.getMergeInfo(0, 2);
    expect(mergeInfo?.sourceVersion).toBe(1);
  });

  it("rejects merge from same branch", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash1", "Initial", "Meta1");
    contract.commitVersion(0, 0, "main", "QmHash2", "Update", "Meta2");
    const result = contract.mergeBranches(0, 0, 1, "Merged", "Meta");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_MERGE_SOURCE);
  });

  it("updates version status successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash", "Changes", "Meta");
    const result = contract.updateVersionStatus(0, 0, false);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const version = contract.getVersion(0, 0);
    expect(version?.status).toBe(false);
  });

  it("rejects status update by non-editor", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash", "Changes", "Meta");
    contract.caller = "ST3FAKE";
    const result = contract.updateVersionStatus(0, 0, false);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(false);
  });

  it("gets version count correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash1", "Changes1", "Meta1");
    contract.commitVersion(0, 0, "main", "QmHash2", "Changes2", "Meta2");
    const result = contract.getVersionCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(2);
  });

  it("checks version existence correctly", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.commitVersion(0, null, "main", "QmHash", "Changes", "Meta");
    const result = contract.checkVersionExistence(0, 0);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    const result2 = contract.checkVersionExistence(0, 1);
    expect(result2.ok).toBe(true);
    expect(result2.value).toBe(false);
  });

  it("sets version fee successfully", () => {
    contract.setAuthorityContract("ST2TEST");
    const result = contract.setVersionFee(20);
    expect(result.ok).toBe(true);
    expect(result.value).toBe(true);
    expect(contract.state.versionFee).toBe(20);
    contract.commitVersion(0, null, "main", "QmHash", "Changes", "Meta");
    expect(contract.stxTransfers).toEqual([{ amount: 20, from: "ST1TEST", to: "ST2TEST" }]);
  });

  it("rejects max versions exceeded", () => {
    contract.setAuthorityContract("ST2TEST");
    contract.state.maxVersions = 1;
    contract.commitVersion(0, null, "main", "QmHash1", "Changes1", "Meta1");
    const result = contract.commitVersion(0, 0, "main", "QmHash2", "Changes2", "Meta2");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MAX_VERSIONS_EXCEEDED);
  });
});