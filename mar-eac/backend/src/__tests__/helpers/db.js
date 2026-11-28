const { Prisma } = require('@prisma/client');
const prisma = require('../../config/database');

// Every collection defined in the Prisma schema (respecting @@map names).
const COLLECTIONS = Prisma.dmmf.datamodel.models.map((m) => m.dbName || m.name);

// Wipes all documents with raw Mongo deletes. This bypasses Prisma's emulated
// relation checks (which made `deleteMany` fail on required relations such as
// ActivityLog -> Organization) while keeping collections and indexes intact.
const cleanDb = async () => {
  for (const coll of COLLECTIONS) {
    await prisma.$runCommandRaw({ delete: coll, deletes: [{ q: {}, limit: 0 }] });
  }
};

module.exports = { cleanDb };
