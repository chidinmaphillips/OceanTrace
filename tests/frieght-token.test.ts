import { describe, it, expect, beforeEach } from "vitest";

interface Event {
  action: string;
  initiator: string;
  amount: bigint;
  recipient: string | null;
  timestamp: bigint;
}

interface MockContract {
  admin: string;
  paused: boolean;
  totalSupply: bigint;
  balances: Map<string, bigint>;
  staked: Map<string, bigint>;
  roles: Map<string, bigint>;
  events: Map<bigint, Event>;
  lastEventId: bigint;
  MAX_SUPPLY: bigint;
  MAX_BATCH_SIZE: bigint;
  ROLE_SHIPPER: bigint;
  ROLE_CARRIER: bigint;
  ROLE_PORT: bigint;

  isAdmin(caller: string): boolean;
  assignRole(caller: string, account: string, role: bigint): { value: boolean } | { error: number };
  setPaused(caller: string, pause: boolean): { value: boolean } | { error: number };
  mint(caller: string, recipient: string, amount: bigint): { value: boolean } | { error: number };
  transfer(caller: string, recipient: string, amount: bigint): { value: boolean } | { error: number };
  batchTransfer(caller: string, recipients: string[], amounts: bigint[]): { value: boolean } | { error: number };
  stake(caller: string, amount: bigint): { value: boolean } | { error: number };
  unstake(caller: string, amount: bigint): { value: boolean } | { error: number };
  burn(caller: string, amount: bigint): { value: boolean } | { error: number };
  getBalance(account: string): { value: bigint };
  getStaked(account: string): { value: bigint };
  getRole(account: string): { value: bigint };
  getEvent(eventId: bigint): { value: Event | undefined };
}

const mockContract: MockContract = {
  admin: "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM",
  paused: false,
  totalSupply: 0n,
  balances: new Map(),
  staked: new Map(),
  roles: new Map(),
  events: new Map(),
  lastEventId: 0n,
  MAX_SUPPLY: 1_000_000_000n,
  MAX_BATCH_SIZE: 10n,
  ROLE_SHIPPER: 1n,
  ROLE_CARRIER: 2n,
  ROLE_PORT: 3n,

  isAdmin(caller: string) {
    return caller === this.admin;
  },

  assignRole(caller: string, account: string, role: bigint) {
    if (!this.isAdmin(caller)) return { error: 100 };
    if (role !== this.ROLE_SHIPPER && role !== this.ROLE_CARRIER && role !== this.ROLE_PORT) return { error: 107 };
    this.roles.set(account, role);
    return { value: true };
  },

  setPaused(caller: string, pause: boolean) {
    if (!this.isAdmin(caller)) return { error: 100 };
    this.paused = pause;
    this.events.set(++this.lastEventId, {
      action: pause ? "pause" : "unpause",
      initiator: caller,
      amount: 0n,
      recipient: null,
      timestamp: BigInt(Math.floor(Date.now() / 1000)),
    });
    return { value: pause };
  },

  mint(caller: string, recipient: string, amount: bigint) {
    if (!this.isAdmin(caller) && this.roles.get(caller) !== this.ROLE_SHIPPER) return { error: 100 };
    if (amount <= 0n) return { error: 106 };
    if (recipient === "SP000000000000000000002Q6VF78") return { error: 105 };
    if (this.totalSupply + amount > this.MAX_SUPPLY) return { error: 103 };
    this.balances.set(recipient, (this.balances.get(recipient) || 0n) + amount);
    this.totalSupply += amount;
    this.events.set(++this.lastEventId, { action: "mint", initiator: caller, amount, recipient, timestamp: BigInt(Math.floor(Date.now() / 1000)) });
    return { value: true };
  },

  transfer(caller: string, recipient: string, amount: bigint) {
    if (this.paused) return { error: 104 };
    if (amount <= 0n) return { error: 106 };
    if (recipient === "SP000000000000000000002Q6VF78") return { error: 105 };
    const bal = this.balances.get(caller) || 0n;
    if (bal < amount) return { error: 101 };
    this.balances.set(caller, bal - amount);
    this.balances.set(recipient, (this.balances.get(recipient) || 0n) + amount);
    this.events.set(++this.lastEventId, { action: "transfer", initiator: caller, amount, recipient, timestamp: BigInt(Math.floor(Date.now() / 1000)) });
    return { value: true };
  },

  batchTransfer(caller: string, recipients: string[], amounts: bigint[]) {
    if (this.paused) return { error: 104 };
    if (recipients.length > Number(this.MAX_BATCH_SIZE)) return { error: 108 };
    if (recipients.length !== amounts.length) return { error: 106 };
    for (let i = 0; i < recipients.length; i++) {
      const recipient = recipients[i];
      const amount = amounts[i];
      if (amount <= 0n) return { error: 106 };
      if (recipient === "SP000000000000000000002Q6VF78") return { error: 105 };
      const bal = this.balances.get(caller) || 0n;
      if (bal < amount) return { error: 101 };
      this.balances.set(caller, bal - amount);
      this.balances.set(recipient, (this.balances.get(recipient) || 0n) + amount);
      this.events.set(++this.lastEventId, { action: "batch-transfer", initiator: caller, amount, recipient, timestamp: BigInt(Math.floor(Date.now() / 1000)) });
    }
    return { value: true };
  },

  stake(caller: string, amount: bigint) {
    if (this.paused) return { error: 104 };
    if (amount <= 0n) return { error: 106 };
    const bal = this.balances.get(caller) || 0n;
    if (bal < amount) return { error: 101 };
    this.balances.set(caller, bal - amount);
    this.staked.set(caller, (this.staked.get(caller) || 0n) + amount);
    this.events.set(++this.lastEventId, { action: "stake", initiator: caller, amount, recipient: null, timestamp: BigInt(Math.floor(Date.now() / 1000)) });
    return { value: true };
  },

  unstake(caller: string, amount: bigint) {
    if (this.paused) return { error: 104 };
    if (amount <= 0n) return { error: 106 };
    const stakeBal = this.staked.get(caller) || 0n;
    if (stakeBal < amount) return { error: 102 };
    this.staked.set(caller, stakeBal - amount);
    this.balances.set(caller, (this.balances.get(caller) || 0n) + amount);
    this.events.set(++this.lastEventId, { action: "unstake", initiator: caller, amount, recipient: null, timestamp: BigInt(Math.floor(Date.now() / 1000)) });
    return { value: true };
  },

  burn(caller: string, amount: bigint) {
    if (this.paused) return { error: 104 };
    if (amount <= 0n) return { error: 106 };
    const bal = this.balances.get(caller) || 0n;
    if (bal < amount) return { error: 101 };
    this.balances.set(caller, bal - amount);
    this.totalSupply -= amount;
    this.events.set(++this.lastEventId, { action: "burn", initiator: caller, amount, recipient: null, timestamp: BigInt(Math.floor(Date.now() / 1000)) });
    return { value: true };
  },

  getBalance(account: string) {
    return { value: this.balances.get(account) || 0n };
  },

  getStaked(account: string) {
    return { value: this.staked.get(account) || 0n };
  },

  getRole(account: string) {
    return { value: this.roles.get(account) || 0n };
  },

  getEvent(eventId: bigint) {
    return { value: this.events.get(eventId) };
  },
};

describe("OceanTrace Freight Token", () => {
  beforeEach(() => {
    mockContract.admin = "ST1PQHQKV0RJXZFY1DGX8MNSNYVE3VGZJSRTPGZGM";
    mockContract.paused = false;
    mockContract.totalSupply = 0n;
    mockContract.balances = new Map();
    mockContract.staked = new Map();
    mockContract.roles = new Map();
    mockContract.events = new Map();
    mockContract.lastEventId = 0n;
  });

  it("should assign role to account by admin", () => {
    const result = mockContract.assignRole(mockContract.admin, "ST2CY5...", mockContract.ROLE_SHIPPER);
    expect(result).toEqual({ value: true });
    expect(mockContract.getRole("ST2CY5...")).toEqual({ value: mockContract.ROLE_SHIPPER });
  });

  it("should prevent non-admin from assigning roles", () => {
    const result = mockContract.assignRole("ST2CY5...", "ST3NB...", mockContract.ROLE_SHIPPER);
    expect(result).toEqual({ error: 100 });
  });

  it("should mint tokens when called by admin", () => {
    const result = mockContract.mint(mockContract.admin, "ST2CY5...", 1000n);
    expect(result).toEqual({ value: true });
    expect(mockContract.getBalance("ST2CY5...")).toEqual({ value: 1000n });
    expect(mockContract.totalSupply).toBe(1000n);
    expect(mockContract.getEvent(1n)?.value?.action).toBe("mint");
  });

  it("should mint tokens when called by shipper", () => {
    mockContract.assignRole(mockContract.admin, "ST2CY5...", mockContract.ROLE_SHIPPER);
    const result = mockContract.mint("ST2CY5...", "ST3NB...", 500n);
    expect(result).toEqual({ value: true });
    expect(mockContract.getBalance("ST3NB...")).toEqual({ value: 500n });
  });

  it("should prevent minting over max supply", () => {
    const result = mockContract.mint(mockContract.admin, "ST2CY5...", 2_000_000_000n);
    expect(result).toEqual({ error: 103 });
  });

  it("should prevent minting with zero amount", () => {
    const result = mockContract.mint(mockContract.admin, "ST2CY5...", 0n);
    expect(result).toEqual({ error: 106 });
  });

  it("should transfer tokens", () => {
    mockContract.mint(mockContract.admin, "ST2CY5...", 500n);
    const result = mockContract.transfer("ST2CY5...", "ST3NB...", 200n);
    expect(result).toEqual({ value: true });
    expect(mockContract.getBalance("ST2CY5...")).toEqual({ value: 300n });
    expect(mockContract.getBalance("ST3NB...")).toEqual({ value: 200n });
    expect(mockContract.getEvent(2n)?.value?.action).toBe("transfer");
  });

  it("should batch transfer tokens", () => {
    mockContract.mint(mockContract.admin, "ST2CY5...", 1000n);
    const result = mockContract.batchTransfer("ST2CY5...", ["ST3NB...", "ST4PF..."], [200n, 300n]);
    expect(result).toEqual({ value: true });
    expect(mockContract.getBalance("ST2CY5...")).toEqual({ value: 500n });
    expect(mockContract.getBalance("ST3NB...")).toEqual({ value: 200n });
    expect(mockContract.getBalance("ST4PF...")).toEqual({ value: 300n });
    expect(mockContract.getEvent(2n)?.value?.action).toBe("batch-transfer");
    expect(mockContract.getEvent(3n)?.value?.action).toBe("batch-transfer");
  });

  it("should prevent batch transfer exceeding limit", () => {
    const recipients = new Array(Number(mockContract.MAX_BATCH_SIZE) + 1).fill("ST3NB...");
    const amounts = new Array(Number(mockContract.MAX_BATCH_SIZE) + 1).fill(100n);
    const result = mockContract.batchTransfer("ST2CY5...", recipients, amounts);
    expect(result).toEqual({ error: 108 });
  });

  it("should stake tokens", () => {
    mockContract.mint(mockContract.admin, "ST2CY5...", 500n);
    const result = mockContract.stake("ST2CY5...", 200n);
    expect(result).toEqual({ value: true });
    expect(mockContract.getBalance("ST2CY5...")).toEqual({ value: 300n });
    expect(mockContract.getStaked("ST2CY5...")).toEqual({ value: 200n });
    expect(mockContract.getEvent(2n)?.value?.action).toBe("stake");
  });

  it("should unstake tokens", () => {
    mockContract.mint(mockContract.admin, "ST2CY5...", 500n);
    mockContract.stake("ST2CY5...", 200n);
    const result = mockContract.unstake("ST2CY5...", 100n);
    expect(result).toEqual({ value: true });
    expect(mockContract.getStaked("ST2CY5...")).toEqual({ value: 100n });
    expect(mockContract.getBalance("ST2CY5...")).toEqual({ value: 400n });
    expect(mockContract.getEvent(3n)?.value?.action).toBe("unstake");
  });

  it("should burn tokens", () => {
    mockContract.mint(mockContract.admin, "ST2CY5...", 500n);
    const result = mockContract.burn("ST2CY5...", 200n);
    expect(result).toEqual({ value: true });
    expect(mockContract.getBalance("ST2CY5...")).toEqual({ value: 300n });
    expect(mockContract.totalSupply).toBe(300n);
    expect(mockContract.getEvent(2n)?.value?.action).toBe("burn");
  });

  it("should not allow operations when paused", () => {
    mockContract.setPaused(mockContract.admin, true);
    expect(mockContract.transfer("ST2CY5...", "ST3NB...", 10n)).toEqual({ error: 104 });
    expect(mockContract.batchTransfer("ST2CY5...", ["ST3NB..."], [10n])).toEqual({ error: 104 });
    expect(mockContract.stake("ST2CY5...", 10n)).toEqual({ error: 104 });
    expect(mockContract.unstake("ST2CY5...", 10n)).toEqual({ error: 104 });
    expect(mockContract.burn("ST2CY5...", 10n)).toEqual({ error: 104 });
  });
});