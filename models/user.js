module.exports = (sequelize, DataTypes) => {
  const User = sequelize.define(
    "User",
    {
      id: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true
      },
      nama: {
        type: DataTypes.STRING(100),
        allowNull: false
      },
      email: {
        type: DataTypes.STRING(150),
        allowNull: false,
        unique: true
      },
      password: {
        type: DataTypes.STRING,
        allowNull: false
      },
      role: {
        type: DataTypes.ENUM("admin", "member"),
        allowNull: false,
        defaultValue: "member"
      },
      refresh_token: {
        type: DataTypes.TEXT,
        allowNull: true
      }
    },
    {
      tableName: "users",
      timestamps: true
    }
  );

  User.associate = (models) => {
    User.hasMany(models.Peminjaman, {
      foreignKey: "user_id",
      as: "peminjaman"
    });

    User.hasMany(models.Ulasan, {
      foreignKey: "user_id",
      as: "ulasan"
    });
  };

  return User;
};
