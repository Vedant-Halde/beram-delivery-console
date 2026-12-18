
require("dotenv").config();

const bcrypt = require("bcryptjs");
const { PrismaClient } = require("@prisma/client");

const db = new PrismaClient();

async function main() {
    const email = process.env.ADMIN_EMAIL;
    const password = process.env.ADMIN_PASSWORD;

    if (!email || !password) {
        throw new Error("ADMIN_EMAIL and ADMIN_PASSWORD must be set in .env");
    }

    const passwordHash = await bcrypt.hash(password, 12);

    const admin = await db.user.upsert({
        where: { email },
        update: {
            name: "System Administrator",
            passwordHash,
            role: "ADMIN",
            isActive: true
        },
        create: {
            name: "System Administrator",
            email,
            passwordHash,
            role: "ADMIN",
            isActive: true
        }
    });

    console.log(`Admin account ready: ${admin.email}`);
}

main()
    .catch((error) => {
        console.error("Admin seeding failed:", error);
        process.exitCode = 1;
    })
    .finally(async () => {
        await db.$disconnect();
    });