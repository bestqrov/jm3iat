// Public packs and prices (MAD / month) — must match the landing page.
// Used by the seed and by the super-admin "reset default packs" action.
module.exports = [
  {
    name: 'Association classique', nameAr: 'جمعية عادية',
    description: 'Membres, réunions, finances, documents', descriptionAr: 'الأعضاء، الاجتماعات، المالية، الوثائق',
    price: 50, currency: 'MAD', billingCycle: 'MONTHLY', assocType: 'REGULAR', size: 'SMALL',
    features: ['Gestion des membres', 'Adhésion en ligne', "Carte d'adhérent numérique", 'Réunions & procès-verbaux', 'Finances & factures', 'Documents & rapports'],
    featuresAr: ['إدارة الأعضاء', 'طلب الانضمام الإلكتروني', 'بطاقة المنخرط الرقمية', 'الاجتماعات والمحاضر', 'المالية والفواتير', 'الوثائق والتقارير'],
    limits: {}, trialDays: 15, isActive: true,
  },
  {
    name: 'Association de projets', nameAr: 'جمعية المشاريع',
    description: 'Modules de base + projets, demandes et actifs', descriptionAr: 'الوحدات الأساسية + المشاريع والطلبات والممتلكات',
    price: 100, currency: 'MAD', billingCycle: 'MONTHLY', assocType: 'PROJECTS', size: 'MEDIUM',
    features: ['Tout le pack classique', 'Gestion de projets', 'Actifs', 'Fiche technique de projet PDF', 'Suivi des demandes'],
    featuresAr: ['كل مميزات الجمعية العادية', 'إدارة المشاريع', 'الممتلكات', 'البطاقة التقنية للمشاريع', 'متابعة الطلبات'],
    limits: {}, trialDays: 15, isActive: true,
  },
  {
    name: "Association de l'eau", nameAr: 'جمعية تدبير الماء',
    description: "Modules de base + réseau d'eau et facturation", descriptionAr: 'الوحدات الأساسية + شبكة الماء والفواتير',
    price: 100, currency: 'MAD', billingCycle: 'MONTHLY', assocType: 'WATER', size: 'MEDIUM',
    features: ['Tout le pack classique', "Réseau d'eau", 'Relevés de compteurs', 'Factures eau', 'Rapports de consommation'],
    featuresAr: ['كل مميزات الجمعية العادية', 'إدارة شبكة الماء', 'قراءة العدادات', 'فواتير الماء', 'تقارير الاستهلاك'],
    limits: {}, trialDays: 15, isActive: true,
  },
  {
    name: 'Association productive', nameAr: 'جمعية إنتاجية',
    description: 'Modules de base + production, ventes, clients', descriptionAr: 'الوحدات الأساسية + الإنتاج والمبيعات والعملاء',
    price: 100, currency: 'MAD', billingCycle: 'MONTHLY', assocType: 'PRODUCTIVE', size: 'MEDIUM',
    features: ['Tout le pack classique', 'Projets & actifs', 'Gestion de production', 'Ventes & clients', 'Événements'],
    featuresAr: ['كل مميزات الجمعية العادية', 'المشاريع والممتلكات', 'إدارة الإنتاج', 'المبيعات والعملاء', 'الفعاليات'],
    limits: {}, trialDays: 15, isActive: true,
  },
  {
    name: 'Association sportive', nameAr: 'جمعية رياضية',
    description: 'Modules de base + sportifs, entraînements et compétitions', descriptionAr: 'الوحدات الأساسية + الرياضيون والتدريبات والمنافسات',
    price: 100, currency: 'MAD', billingCycle: 'MONTHLY', assocType: 'SPORTIF', size: 'MEDIUM',
    features: ['Tout le pack classique', 'Sportifs & équipes', 'Entraînements & matchs', 'Licences sportives', 'Résultats & classements'],
    featuresAr: ['كل مميزات الجمعية العادية', 'الرياضيون والفرق', 'التدريبات والمباريات', 'التراخيص الرياضية', 'النتائج والترتيب'],
    limits: {}, trialDays: 15, isActive: true,
  },
  {
    name: 'Pack PRO', nameAr: 'باقة PRO',
    description: 'Tous les modules — grandes associations multi-activités', descriptionAr: 'جميع الوحدات — للجمعيات الكبيرة والمتعددة النشاطات',
    price: 250, currency: 'MAD', billingCycle: 'MONTHLY', assocType: 'PRO', size: 'LARGE',
    features: ['Tous les packs', 'Projets & actifs', "Réseau d'eau", 'Production & ventes', 'Transport scolaire inclus', 'Support prioritaire'],
    featuresAr: ['كل الباقات', 'المشاريع والممتلكات', 'شبكة الماء', 'الإنتاج والمبيعات', 'النقل المدرسي مجاناً', 'دعم أولوي'],
    limits: {}, trialDays: 15, isActive: true,
  },
];
