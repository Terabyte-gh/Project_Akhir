const express = require("express");
const peminjamanController = require("../controller/peminjamanController");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");

const router = express.Router();

router.use(authMiddleware);

router.get("/", peminjamanController.getAll);
router.get("/:id", peminjamanController.getById);
router.post("/", peminjamanController.create);
router.put("/:id", peminjamanController.update);
router.delete("/:id", authorizeRoles("admin"), peminjamanController.remove);

module.exports = router;
