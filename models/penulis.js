module.exports = (sequelize, DataTypes) => {
  const Penulis = sequelize.define(
    "Penulis",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      nama: {
        type: DataTypes.STRING(120),
        allowNull: false
      },
      negara: {
        type: DataTypes.STRING(80),
        allowNull: true
      },
      biografi: {
        type: DataTypes.TEXT,
        allowNull: true
      }
    },
    {
      tableName: "penulis",
      timestamps: true
    }
  );

  Penulis.associate = (models) => {
    Penulis.hasMany(models.Komik, {
      foreignKey: "penulis_id",
      as: "komik"
    });
  };

  return Penulis;
};
