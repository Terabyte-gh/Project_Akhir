const express = require("express");
const komikController = require("../controller/komikController");
const authMiddleware = require("../middleware/authMiddleware");
const authorizeRoles = require("../middleware/roleMiddleware");
const { uploadCoverMiddleware } = require("../middleware/uploadMiddleware");

const router = express.Router();

router.get("/", komikController.getAll);
router.get("/:id", komikController.getById);
router.post("/", authMiddleware, authorizeRoles("admin"), komikController.create);
router.put("/:id", authMiddleware, authorizeRoles("admin"), komikController.update);
router.patch(
  "/:id/cover",
  authMiddleware,
  authorizeRoles("admin"),
  uploadCoverMiddleware.single("cover"),
  komikController.uploadCover
);
router.delete("/:id", authMiddleware, authorizeRoles("admin"), komikController.remove);

module.exports = router;
