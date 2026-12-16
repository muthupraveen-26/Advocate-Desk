/**
 * One-off cleanup: removes the auto-seeded "Starter Layout" global templates
 * (and their stored DOCX files) that the old onModuleInit seeding created.
 * Admin-uploaded or advocate-uploaded templates are never touched.
 *
 * Usage: node scripts/remove-starter-templates.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(new URL('../../api/package.json', import.meta.url));
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

const UPLOAD_ROOT = path.resolve(new URL('../../api', import.meta.url).pathname, 'uploads');
const NEUTRAL_ROOT = path.resolve(process.cwd(), 'api', 'uploads');

const starters = await prisma.documentTemplate.findMany({
  where: { name: { contains: 'Starter Layout' } },
  include: { versions: true },
});

console.log(`Found ${starters.length} seeded starter template(s).`);

const removedFiles = new Set();
for (const t of starters) {
  await prisma.templateVersion.deleteMany({ where: { templateId: t.id } });
  await prisma.documentTemplate.delete({ where: { id: t.id } });
  removedFiles.add(t.storageKey);
  for (const v of t.versions) removedFiles.add(v.storageKey);
  console.log(`✅ deleted template "${t.name}" (${t.storageKey})`);
}

for (const key of removedFiles) {
  for (const base of [NEUTRAL_ROOT, UPLOAD_ROOT]) {
    const filePath = path.join(base, key);
    if (fs.existsSync(filePath)) {
      fs.unlinkSync(filePath);
      console.log(`🗑  removed file ${key}`);
      break;
    }
  }
}

const orphanFolder = path.join(NEUTRAL_ROOT, 'global-templates');
if (fs.existsSync(orphanFolder) && fs.readdirSync(orphanFolder).length === 0) {
  fs.rmdirSync(orphanFolder);
  console.log('🗑  removed empty global-templates folder');
}

const remaining = await prisma.documentTemplate.count();
console.log(`\nDone — ${remaining} template(s) remain in the library (admin/advocate uploads).`);
await prisma.$disconnect();
