module.exports = (sequelize, DataTypes) => {
  const Peminjaman = sequelize.define(
    "Peminjaman",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      user_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      komik_id: {
        type: DataTypes.INTEGER,
        allowNull: false
      },
      tanggal_pinjam: {
        type: DataTypes.DATEONLY,
        allowNull: false
      },
      tanggal_jatuh_tempo: {
        type: DataTypes.DATEONLY,
        allowNull: false
      },
      tanggal_kembali: {
        type: DataTypes.DATEONLY,
        allowNull: true
      },
      status: {
        type: DataTypes.ENUM("dipinjam", "dikembalikan", "terlambat"),
        allowNull: false,
        defaultValue: "dipinjam"
      },
      catatan: {
        type: DataTypes.TEXT,
        allowNull: true
      }
    },
    {
      tableName: "peminjaman",
      timestamps: true
    }
  );

  Peminjaman.associate = (models) => {
    Peminjaman.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user"
    });

    Peminjaman.belongsTo(models.Komik, {
      foreignKey: "komik_id",
      as: "komik"
    });
  };

  return Peminjaman;
};
