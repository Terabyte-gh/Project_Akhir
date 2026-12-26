module.exports = (sequelize, DataTypes) => {
  const Ulasan = sequelize.define(
    "Ulasan",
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
      rating: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
          min: 1,
          max: 5
        }
      },
      komentar: {
        type: DataTypes.TEXT,
        allowNull: false
      }
    },
    {
      tableName: "ulasan",
      timestamps: true,
      indexes: [
        {
          unique: true,
          fields: ["user_id", "komik_id"]
        }
      ]
    }
  );

  Ulasan.associate = (models) => {
    Ulasan.belongsTo(models.User, {
      foreignKey: "user_id",
      as: "user"
    });

    Ulasan.belongsTo(models.Komik, {
      foreignKey: "komik_id",
      as: "komik"
    });
  };

  return Ulasan;
};
