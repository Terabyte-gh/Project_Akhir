require("dotenv").config();
const bcrypt = require("bcrypt");
const connectDatabase = require("../config/db");
const db = require("../models");

async function seed() {
  try {
    await connectDatabase();

    const adminPassword = await bcrypt.hash("Admin123!", 10);
    const memberPassword = await bcrypt.hash("Member123!", 10);

    const [admin] = await db.User.findOrCreate({
      where: { email: "admin@perpustakaan.id" },
      defaults: {
        nama: "Admin Perpustakaan",
        password: adminPassword,
        role: "admin"
      }
    });

    const [member] = await db.User.findOrCreate({
      where: { email: "rina@perpustakaan.id" },
      defaults: {
        nama: "Rina Pembaca",
        password: memberPassword,
        role: "member"
      }
    });

    const [oda] = await db.Penulis.findOrCreate({
      where: { nama: "Eiichiro Oda" },
      defaults: {
        negara: "Jepang",
        biografi: "Mangaka Jepang pencipta seri komik petualangan One Piece."
      }
    });

    const [kishimoto] = await db.Penulis.findOrCreate({
      where: { nama: "Masashi Kishimoto" },
      defaults: {
        negara: "Jepang",
        biografi: "Mangaka Jepang pencipta seri komik aksi Naruto."
      }
    });

    const [sweta] = await db.Penulis.findOrCreate({
      where: { nama: "Sweta Kartika" },
      defaults: {
        negara: "Indonesia",
        biografi: "Komikus Indonesia pencipta serial Grey & Jingga dan Nusantaranger."
      }
    });

    const [petualangan] = await db.Genre.findOrCreate({
      where: { nama: "Petualangan" },
      defaults: { deskripsi: "Kisah perjalanan dan eksplorasi dunia baru." }
    });
    const [fantasi] = await db.Genre.findOrCreate({
      where: { nama: "Fantasi" },
      defaults: { deskripsi: "Cerita dengan unsur magis dan imajinatif." }
    });
    const [aksi] = await db.Genre.findOrCreate({
      where: { nama: "Aksi" },
      defaults: { deskripsi: "Cerita penuh pertarungan dan ketegangan." }
    });
    const [romansa] = await db.Genre.findOrCreate({
      where: { nama: "Romansa" },
      defaults: { deskripsi: "Cerita hubungan dan dinamika perasaan antar tokoh." }
    });

    const [onePiece] = await db.Komik.findOrCreate({
      where: { isbn: "978-4-08-872509-3" },
      defaults: {
        judul: "One Piece Vol. 1: Romance Dawn",
        sinopsis: "Monkey D. Luffy memulai pelayaran untuk menjadi Raja Bajak Laut.",
        tahun_terbit: 1997,
        stok: 5,
        penulis_id: oda.id
      }
    });
    await onePiece.setGenre([petualangan, fantasi, aksi]);

    const [naruto] = await db.Komik.findOrCreate({
      where: { isbn: "978-4-08-872840-7" },
      defaults: {
        judul: "Naruto Vol. 1: Uzumaki Naruto",
        sinopsis: "Perjuangan ninja muda dari Desa Konoha meraih cita-cita sebagai Hokage.",
        tahun_terbit: 1999,
        stok: 4,
        penulis_id: kishimoto.id
      }
    });
    await naruto.setGenre([petualangan, aksi]);

    const [greyJingga] = await db.Komik.findOrCreate({
      where: { isbn: "978-602-02-4982-7" },
      defaults: {
        judul: "Grey & Jingga: The Twilight",
        sinopsis: "Kisah persahabatan masa kecil Grey dan Jingga di bangku kuliah.",
        tahun_terbit: 2014,
        stok: 3,
        penulis_id: sweta.id
      }
    });
    await greyJingga.setGenre([romansa]);

    await db.Peminjaman.findOrCreate({
      where: {
        user_id: member.id,
        komik_id: onePiece.id,
        status: "dipinjam"
      },
      defaults: {
        tanggal_pinjam: "2026-12-20",
        tanggal_jatuh_tempo: "2026-12-27",
        catatan: "Peminjaman contoh hasil seeder."
      }
    });

    await db.Ulasan.findOrCreate({
      where: {
        user_id: member.id,
        komik_id: onePiece.id
      },
      defaults: {
        rating: 5,
        komentar: "Cerita petualangan awal yang seru dan penuh semangat!"
      }
    });

    console.log("Seed database perpustakaan berhasil.");
    console.log(`Admin : ${admin.email} / Admin123!`);
    console.log(`Member: ${member.email} / Member123!`);
  } finally {
    await db.sequelize.close();
  }
}

seed().catch((error) => {
  console.error("Seed gagal:", error.message);
  process.exit(1);
});
