const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');

const prisma = new PrismaClient();

async function main() {
  console.log('🌱 Seeding database...');

  // Create Super Admin
  const superAdminEmail = process.env.SUPER_ADMIN_EMAIL || 'superadmin@mareac.ma';
  const superAdminPassword = process.env.SUPER_ADMIN_PASSWORD || 'SuperAdmin@123';

  const existingSuperAdmin = await prisma.user.findUnique({ where: { email: superAdminEmail } });
  if (!existingSuperAdmin) {
    await prisma.user.create({
      data: {
        email: superAdminEmail,
        password: await bcrypt.hash(superAdminPassword, 12),
        name: 'Super Admin',
        role: 'SUPER_ADMIN',
      },
    });
    console.log(`✅ Super Admin created: ${superAdminEmail}`);
  } else {
    console.log(`ℹ️  Super Admin already exists: ${superAdminEmail}`);
  }

  // Create sample organization
  const sampleOrgEmail = 'assoc@example.ma';
  const existingOrg = await prisma.organization.findUnique({ where: { email: sampleOrgEmail } });

  if (!existingOrg) {
    const trialEndsAt = new Date();
    trialEndsAt.setDate(trialEndsAt.getDate() + 3);

    const org = await prisma.organization.create({
      data: {
        name: 'جمعية النور للتنمية المحلية',
        email: sampleOrgEmail,
        phone: '0612345678',
        city: 'تارودانت',
        region: 'سوس-ماسة',
        description: 'جمعية تعنى بالتنمية المحلية ومشاريع الماء والطرق',
        trialEndsAt,
      },
    });

    const adminUser = await prisma.user.create({
      data: {
        organizationId: org.id,
        name: 'أحمد بنعلي',
        email: 'admin@example.ma',
        password: await bcrypt.hash('Admin@123', 12),
        role: 'ADMIN',
      },
    });

    await prisma.subscription.create({
      data: {
        organizationId: org.id,
        plan: 'PREMIUM',
        status: 'TRIAL',
        expiresAt: trialEndsAt,
      },
    });

    // Add sample members
    const members = [
      { name: 'محمد الأمين', role: 'PRESIDENT', phone: '0661234567' },
      { name: 'فاطمة الزهراء', role: 'VICE_PRESIDENT', phone: '0662345678' },
      { name: 'يوسف المالكي', role: 'TREASURER', phone: '0663456789' },
      { name: 'عائشة بنسعيد', role: 'SECRETARY', phone: '0664567890' },
      { name: 'حسن الإدريسي', role: 'MEMBER', phone: '0665678901' },
      { name: 'خديجة الأمين', role: 'MEMBER', phone: '0666789012' },
    ];

    await prisma.member.createMany({
      data: members.map((m) => ({ ...m, organizationId: org.id })),
    });

    // Add sample transactions
    await prisma.transaction.createMany({
      data: [
        { organizationId: org.id, type: 'INCOME', amount: 5000, category: 'اشتراكات', description: 'اشتراكات الأعضاء', date: new Date() },
        { organizationId: org.id, type: 'INCOME', amount: 10000, category: 'تبرعات', description: 'تبرع من جماعة تارودانت', date: new Date() },
        { organizationId: org.id, type: 'EXPENSE', amount: 2000, category: 'لوازم مكتبية', description: 'أدوات مكتب', date: new Date() },
      ],
    });

    // Add welcome reminder
    await prisma.reminder.create({
      data: {
        organizationId: org.id,
        type: 'CUSTOM',
        title: 'مرحباً بكم في منصة Mar E-A.C',
        message: 'يمكنكم الآن إدارة أنشطة جمعيتكم بكل سهولة. ابدأوا بإضافة الأعضاء وتسجيل الاجتماعات.',
        scheduledFor: new Date(),
      },
    });

    console.log(`✅ Sample organization created: ${org.name}`);
    console.log(`   Admin: ${adminUser.email} / Admin@123`);
  } else {
    console.log(`ℹ️  Sample organization already exists`);
  }

  // ── Default Packs ─────────────────────────────────────────────────────────
  const existingPacks = await prisma.pack.count();
  if (existingPacks === 0) {
    // Same packs and prices as the public landing page (MAD / month)
    const defaultPacks = require('../src/config/defaultPacks');

    for (const pack of defaultPacks) {
      await prisma.pack.create({ data: pack });
    }
    console.log(`✅ ${defaultPacks.length} default packs seeded`);
  } else {
    console.log(`ℹ️  Packs already exist (${existingPacks}), skipping`);
  }

  // ── Demo cooperative ──────────────────────────────────────────────────────
  const demoCoopEmail = 'demo-coop@ma3ridona.ma';
  let demoCoop = await prisma.organization.findUnique({ where: { email: demoCoopEmail } });
  if (!demoCoop) {
    demoCoop = await prisma.organization.create({
      data: {
        name: 'Coopérative Démo Ma3ridona',
        nameAr: 'تعاونية معرضنا التجريبية',
        email: demoCoopEmail,
        phone: '0600000000',
        city: 'Tiznit',
        cityAr: 'تيزنيت',
        region: 'Souss-Massa',
        modules: ['COMMERCE', 'COOP'],
        conversionStatus: 'CONVERTED',
        conversionApprovedAt: new Date(),
        trialEndsAt: new Date('2030-01-01'),
      },
    });
    console.log('✅ Demo coop created');
  } else {
    // Ensure existing demo coop has COOP module + CONVERTED status
    const needsUpdate = !demoCoop.modules?.includes('COOP') || demoCoop.conversionStatus !== 'CONVERTED';
    if (needsUpdate) {
      const modules = [...new Set([...(demoCoop.modules || []), 'COOP', 'COMMERCE'])];
      await prisma.organization.update({
        where: { id: demoCoop.id },
        data: { modules, conversionStatus: 'CONVERTED', conversionApprovedAt: new Date() },
      });
      demoCoop = await prisma.organization.findUnique({ where: { email: demoCoopEmail } });
      console.log('✅ Demo coop updated: COOP module + CONVERTED status');
    } else {
      console.log('ℹ️  Demo coop already exists and configured');
    }
  }

  // Without a subscription the demo coop cannot open any module
  const demoSub = await prisma.subscription.findUnique({ where: { organizationId: demoCoop.id } });
  if (!demoSub) {
    await prisma.subscription.create({
      data: { organizationId: demoCoop.id, plan: 'PREMIUM', status: 'ACTIVE', expiresAt: new Date('2030-01-01') },
    });
    console.log('✅ Demo coop subscription created');
  }

  const existingProducts = await prisma.commerceProduct.count({ where: { organizationId: demoCoop.id } });
  if (existingProducts === 0) {
    const demoProducts = [
      { name: 'Huile d\'Argan Pure 100ml', nameAr: 'زيت أركان نقي 100مل', category: 'زيت أركان', sellingPrice: 89, costPrice: 45, unit: 'flacon', stock: 24 },
      { name: 'Miel de l\'Atlas 250g',     nameAr: 'عسل الأطلس الجبلي 250غ', category: 'العسل', sellingPrice: 120, costPrice: 60, unit: 'bocal', stock: 18 },
      { name: 'Safran de Taliouine 1g',    nameAr: 'زعفران تالوين أصيل 1غ', category: 'الزعفران', sellingPrice: 65, costPrice: 30, unit: 'sachet', stock: 30 },
      { name: 'Tapis Berbère Tissé Main',  nameAr: 'سجادة بربرية يدوية', category: 'المنسوجات والسجاد', sellingPrice: 450, costPrice: 200, unit: 'pièce', stock: 8 },
      { name: 'Poterie Artisanale Tiznit', nameAr: 'فخار صافي تيزنيت', category: 'الفخار والخزف', sellingPrice: 180, costPrice: 80, unit: 'pièce', stock: 12 },
      { name: 'Huile d\'Olive Artisanale 500ml', nameAr: 'زيت الزيتون البلدي 500مل', category: 'زيت الزيتون', sellingPrice: 75, costPrice: 35, unit: 'bouteille', stock: 20 },
    ];

    for (const p of demoProducts) {
      const product = await prisma.commerceProduct.create({
        data: {
          organizationId: demoCoop.id,
          name: p.name, nameAr: p.nameAr,
          category: p.category,
          sellingPrice: p.sellingPrice, costPrice: p.costPrice,
          unit: p.unit, isActive: true,
        },
      });
      await prisma.commerceStockMovement.create({
        data: { organizationId: demoCoop.id, productId: product.id, type: 'IN', quantity: p.stock, reference: 'SEED' },
      });
    }
    console.log('✅ 6 demo products seeded');
  } else {
    console.log(`ℹ️  Demo products already exist (${existingProducts})`);
  }

  // ── Demo coop admin user ──────────────────────────────────────────────────
  const demoAdminEmail = 'admin@ma3ridona.ma';
  const existingDemoAdmin = await prisma.user.findUnique({ where: { email: demoAdminEmail } });
  if (!existingDemoAdmin) {
    await prisma.user.create({
      data: {
        email: demoAdminEmail,
        password: await bcrypt.hash('Ma3ridona@123', 12),
        name: 'Admin Ma3ridona',
        role: 'ADMIN',
        organizationId: demoCoop.id,
      },
    });
    console.log('✅ Demo coop admin created: admin@ma3ridona.ma / Ma3ridona@123');
  } else {
    console.log('ℹ️  Demo coop admin already exists');
  }

  console.log('\n✨ Seeding complete!\n');
  console.log('📌 Login credentials:');
  console.log(`   Super Admin: ${superAdminEmail} / ${superAdminPassword}`);
  console.log('   Sample Admin: admin@example.ma / Admin@123');
  console.log('   Ma3ridona Admin: admin@ma3ridona.ma / Ma3ridona@123');
}

main()
  .catch((e) => {
    console.error('Seed error:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
