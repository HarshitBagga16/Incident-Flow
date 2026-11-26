import {
  describe,
  test,
  expect,
  beforeAll,
  beforeEach,
  afterEach,
  afterAll,
  jest,
} from "@jest/globals";
import { hash } from "bcrypt";
import { randomUUID } from "node:crypto";

import sequelize from "../../src/config/database.js";
import User from "../../src/models/User.js";
import RefreshToken from "../../src/models/RefreshToken.js";

import {
  generateRefreshToken,
  hashRefreshToken,
} from "../../src/utils/refreshToken.js";
import { refreshAccessToken } from "../../src/controllers/auth.controller.js";

const makeResponse = () => ({
  status: function (code) {
    this.statusCode = code;
    return this;
  },
  json: function (body) {
    this.body = body;
    return this;
  },
});

describe("Refresh Token Concurrency - PostgreSQL Integration", () => {
  let user;

  beforeAll(async () => {
    if (process.env.NODE_ENV !== "test") {
      throw new Error("Tests must run in test environment");
    }

    process.env.JWT_SECRET = "incidentflow-integration-test-secret";

    await sequelize.authenticate();

    expect(sequelize.getDatabaseName()).toBe("incidentflow_test");
  });

  beforeEach(async () => {
    user = await User.create({
      name: "Refresh Token Tester",
      email: `refresh-${randomUUID()}@test.com`,
      password: await hash("StrongPassword123!", 10),
      role: "engineer",
    });
  });

  afterEach(async () => {
    if (user) {
      await RefreshToken.destroy({
        where: { userId: user.id },
      });

      await User.destroy({
        where: { id: user.id },
        force: true,
      });

      user = null;
    }
  });

  afterAll(async () => {
    await sequelize.close();
  });

  test("only one of two simultaneous refresh requests should rotate the token", async () => {
    const oldToken = generateRefreshToken();
    const familyId = randomUUID();

    await RefreshToken.create({
      userId: user.id,
      familyId,
      tokenHash: hashRefreshToken(oldToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      revokedAt: null,
    });

    // Preserve the original Sequelize method.
    const originalFindOne = RefreshToken.findOne;

    // Synchronize both requests after their database reads.
    let readCount = 0;
    let releaseBothReads;

    const bothReadsReady = new Promise((resolve) => {
      releaseBothReads = resolve;
    });

    RefreshToken.findOne = async function (...args) {
      const result = await originalFindOne.apply(this, args);

      readCount++;

      if (readCount === 2) {
        releaseBothReads();
      }

      await bothReadsReady;

      return result;
    };

    const reqA = {
      body: { refreshToken: oldToken },
    };

    const reqB = {
      body: { refreshToken: oldToken },
    };

    const resA = makeResponse();
    const resB = makeResponse();

    const nextA = jest.fn();
    const nextB = jest.fn();

    try {
      await Promise.all([
        refreshAccessToken(reqA, resA, nextA),
        refreshAccessToken(reqB, resB, nextB),
      ]);
    } finally {
      // Restore the original Sequelize method.
      RefreshToken.findOne = originalFindOne;
    }

    // Exactly one request should succeed.
    const statuses = [resA.statusCode, resB.statusCode].sort();

    expect(statuses).toEqual([200, 401]);

    // Neither request should produce an unexpected server error.
    expect(nextA).not.toHaveBeenCalled();
    expect(nextB).not.toHaveBeenCalled();

    // Verify the actual PostgreSQL records.
    const familyTokens = await RefreshToken.findAll({
      where: { familyId },
    });

    expect(familyTokens).toHaveLength(2);

    const originalRecord = familyTokens.find(
      (token) => token.tokenHash === hashRefreshToken(oldToken),
    );

    expect(originalRecord).toBeDefined();
    expect(originalRecord.revokedAt).not.toBeNull();

    const activeTokens = familyTokens.filter(
      (token) => token.revokedAt === null,
    );

    expect(activeTokens).toHaveLength(1);

    // Only the successful response receives a replacement token.
    const successfulResponse = resA.statusCode === 200 ? resA : resB;
    const rejectedResponse = resA.statusCode === 401 ? resA : resB;

    expect(successfulResponse.body.success).toBe(true);
    expect(successfulResponse.body.refreshToken).toBeTruthy();

    expect(rejectedResponse.body.message).toBe(
      "Refresh token already used or expired",
    );
  });

  test("reusing a revoked refresh token should revoke all active tokens in its family", async () => {
    const familyId = randomUUID();

    const stolenToken = generateRefreshToken();
    const activeToken1 = generateRefreshToken();
    const activeToken2 = generateRefreshToken();

    // Token A: previously rotated and revoked.
    await RefreshToken.create({
      userId: user.id,
      familyId,
      tokenHash: hashRefreshToken(stolenToken),
      expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      revokedAt: new Date(Date.now() - 60_000),
    });

    // Token B and C: still active in the same family.
    await RefreshToken.bulkCreate([
      {
        userId: user.id,
        familyId,
        tokenHash: hashRefreshToken(activeToken1),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: null,
      },
      {
        userId: user.id,
        familyId,
        tokenHash: hashRefreshToken(activeToken2),
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
        revokedAt: null,
      },
    ]);

    const req = {
      body: {
        refreshToken: stolenToken,
      },
    };

    const res = makeResponse();
    const next = jest.fn();

    await refreshAccessToken(req, res, next);

    expect(res.statusCode).toBe(401);

    expect(res.body).toEqual({
      success: false,
      message: "Refresh token reuse detected. Please log in again.",
    });

    expect(next).not.toHaveBeenCalled();

    // Read the actual database records.
    const familyTokens = await RefreshToken.findAll({
      where: { familyId },
    });

    expect(familyTokens).toHaveLength(3);

    // Every token in this family should now be revoked.
    for (const token of familyTokens) {
      expect(token.revokedAt).not.toBeNull();
    }

    const activeTokens = familyTokens.filter(
      (token) => token.revokedAt === null,
    );

    expect(activeTokens).toHaveLength(0);
  });
});
