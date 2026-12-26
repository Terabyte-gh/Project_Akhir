const crypto = require("crypto");
const jwt = require("jsonwebtoken");

function getAccessSecret() {
  if (!process.env.JWT_SECRET) {
    throw new Error("JWT_SECRET belum diatur di environment variable.");
  }
  return process.env.JWT_SECRET;
}

function getRefreshSecret() {
  const secret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
  if (!secret) {
    throw new Error("JWT_REFRESH_SECRET belum diatur di environment variable.");
  }
  return secret;
}

function generateAccessToken(user) {
  return jwt.sign(
    {
      id: user.id,
      nama: user.nama,
      email: user.email,
      role: user.role,
      type: "access"
    },
    getAccessSecret(),
    {
      expiresIn: process.env.JWT_EXPIRES || "15m"
    }
  );
}

function generateRefreshToken(user) {
  // jti memastikan setiap rotasi refresh token unik meski terjadi di detik yang sama.
  return jwt.sign(
    {
      id: user.id,
      role: user.role,
      type: "refresh",
      jti: crypto.randomUUID()
    },
    getRefreshSecret(),
    {
      expiresIn: process.env.JWT_REFRESH_EXPIRES || "7d"
    }
  );
}

function verifyAccessToken(token) {
  const decoded = jwt.verify(token, getAccessSecret());
  if (decoded.type !== "access") {
    throw new Error("Jenis token tidak valid untuk akses endpoint.");
  }
  return decoded;
}

function verifyRefreshToken(token) {
  const decoded = jwt.verify(token, getRefreshSecret());
  if (decoded.type !== "refresh") {
    throw new Error("Jenis token bukan refresh token.");
  }
  return decoded;
}

function hashToken(token) {
  return crypto.createHash("sha256").update(String(token)).digest("hex");
}

function compareHashedToken(rawToken, storedHash) {
  if (!rawToken || !storedHash) {
    return false;
  }
  const incomingBuffer = Buffer.from(hashToken(rawToken), "utf8");
  const storedBuffer = Buffer.from(String(storedHash), "utf8");
  if (incomingBuffer.length !== storedBuffer.length) {
    return false;
  }
  return crypto.timingSafeEqual(incomingBuffer, storedBuffer);
}

module.exports = {
  generateAccessToken,
  generateRefreshToken,
  verifyAccessToken,
  verifyRefreshToken,
  hashToken,
  compareHashedToken
};
