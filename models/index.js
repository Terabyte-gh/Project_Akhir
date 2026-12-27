"use strict";

const Sequelize = require("sequelize");
const process = require("process");
const pg = require("pg");

const env = process.env.NODE_ENV || "development";
const allConfigs = require("../config/config.js");
const config = allConfigs[env] || allConfigs.development;
const db = {};

// Import eksplisit agar bundler serverless Vercel selalu menyertakan seluruh model.
const modelDefiners = [
  require("./user"),
  require("./penulis"),
  require("./genre"),
  require("./komik"),
  require("./peminjaman"),
  require("./ulasan")
];

let sequelize = null;
let initError = null;

try {
  if (config.use_env_variable) {
    const rawUrl =
      process.env[config.use_env_variable] || process.env.DATABASE_URL || "";
    const connectionUrl = rawUrl.trim();

    if (!connectionUrl) {
      throw new Error(
        `Environment variable ${config.use_env_variable} belum diatur.`
      );
    }

    // Hapus query sslmode agar konfigurasi SSL dari dialectOptions tidak tertimpa.
    const url = new URL(connectionUrl);
    url.searchParams.delete("sslmode");

    sequelize = new Sequelize(url.toString(), {
      ...config,
      dialect: "postgres",
      dialectModule: pg,
      dialectOptions: {
        ssl: {
          require: true,
          rejectUnauthorized: false
        }
      }
    });
  } else {
    sequelize = new Sequelize(
      config.database,
      config.username,
      config.password,
      {
        ...config,
        dialectModule: pg
      }
    );
  }

  for (const defineModel of modelDefiners) {
    const model = defineModel(sequelize, Sequelize.DataTypes);
    db[model.name] = model;
  }

  Object.keys(db).forEach((modelName) => {
    if (db[modelName].associate) {
      db[modelName].associate(db);
    }
  });
} catch (error) {
  initError = error;
}

db.sequelize = sequelize;
db.Sequelize = Sequelize;
db.initError = initError;

module.exports = db;
