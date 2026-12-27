const db = require("../models");

async function connectDatabase() {
  try {
    if (db.initError) {
      throw db.initError;
    }

    await db.sequelize.authenticate();
    console.log("Database connected successfully");

    const shouldAlter = process.env.DB_SYNC_ALTER !== "false";
    await db.sequelize.sync({ alter: shouldAlter });
    console.log("Database synchronized");
  } catch (err) {
    console.error("Database connection failed:", err.message);
    throw err;
  }
}

module.exports = connectDatabase;
