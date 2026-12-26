module.exports = (sequelize, DataTypes) => {
  const Komik = sequelize.define(
    "Komik",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      judul: {
        type: DataTypes.STRING(200),
        allowNull: false
      },
      sinopsis: {
        type: DataTypes.TEXT,
        allowNull: false
      },
      tahun_terbit: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      isbn: {
        type: DataTypes.STRING(30),
        allowNull: true,
        unique: true
      },
      stok: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 1
      },
      cover_url: {
        type: DataTypes.STRING(500),
        allowNull: true
      },
      penulis_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      }
    },
    {
      tableName: "komik",
      timestamps: true
    }
  );

  Komik.associate = (models) => {
    Komik.belongsTo(models.Penulis, {
      foreignKey: "penulis_id",
      as: "penulis"
    });

    Komik.belongsToMany(models.Genre, {
      through: "komik_genre",
      foreignKey: "komik_id",
      otherKey: "genre_id",
      as: "genre"
    });

    Komik.hasMany(models.Peminjaman, {
      foreignKey: "komik_id",
      as: "peminjaman"
    });

    Komik.hasMany(models.Ulasan, {
      foreignKey: "komik_id",
      as: "ulasan"
    });
  };

  return Komik;
};
