import {
  LeadPriority,
  LeadSource,
  LeadStatus,
  LeadVisibility,
  PrismaClient,
} from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { PERMISSION_REGISTRY } from '../src/permissions/permission-registry';

const prisma = new PrismaClient();

const DEMO_PASSWORD = 'Password@123';
const SALT_ROUNDS = 10;

async function main() {
  console.log('Seeding LeadZam CRM database...');

  // 1. Upsert all permissions from the single source-of-truth registry
  const permissionMap = new Map<string, string>();
  for (const def of PERMISSION_REGISTRY) {
    const perm = await prisma.permission.upsert({
      where: { key: def.key },
      update: {
        group: def.group,
        label: def.label,
        description: def.description,
        ownerOnly: def.ownerOnly,
      },
      create: {
        key: def.key,
        group: def.group,
        label: def.label,
        description: def.description,
        ownerOnly: def.ownerOnly,
      },
    });
    permissionMap.set(perm.key, perm.id);
  }

  const passwordHash = await bcrypt.hash(DEMO_PASSWORD, SALT_ROUNDS);

  // Clean existing tenant data idempotently for clean re-seeding
  await prisma.lead.deleteMany();
  await prisma.rolePermission.deleteMany();
  await prisma.user.deleteMany();
  await prisma.role.deleteMany();
  await prisma.organisation.deleteMany();

  // =========================================================
  // ORGANISATION A: Acme Cloud Technologies
  // =========================================================
  const orgA = await prisma.organisation.create({
    data: {
      name: 'Acme Cloud Technologies',
    },
  });

  const createRoleWithPermissions = async (
    organisationId: string,
    name: string,
    description: string,
    leadVisibility: LeadVisibility,
    permissionKeys: string[],
  ) => {
    return prisma.role.create({
      data: {
        name,
        description,
        leadVisibility,
        organisationId,
        rolePermissions: {
          create: permissionKeys.map((key) => {
            const permissionId = permissionMap.get(key);
            if (!permissionId) {
              throw new Error(`Unknown permission key in seed: ${key}`);
            }
            return { permissionId };
          }),
        },
      },
    });
  };

  const juniorCallerRole = await createRoleWithPermissions(
    orgA.id,
    'Junior Caller',
    'Can view and update leads assigned directly to them.',
    LeadVisibility.ASSIGNED_ONLY,
    ['leads.view', 'leads.edit'],
  );

  const seniorCallerRole = await createRoleWithPermissions(
    orgA.id,
    'Senior Caller',
    'Can view, create, edit, and assign their own leads.',
    LeadVisibility.ASSIGNED_ONLY,
    ['leads.view', 'leads.create', 'leads.edit', 'leads.assign'],
  );

  const managerRole = await createRoleWithPermissions(
    orgA.id,
    'Manager',
    'Full access to all organisation leads, CSV exports, and read-only team/role visibility.',
    LeadVisibility.ALL_ORG,
    [
      'leads.view',
      'leads.create',
      'leads.edit',
      'leads.delete',
      'leads.assign',
      'leads.export',
      'team.view',
      'roles.view',
      'organisation.view',
    ],
  );

  const saumya = await prisma.user.create({
    data: {
      email: 'saumya.kashyap@acmecloud.in',
      passwordHash,
      firstName: 'Saumya',
      lastName: 'Kashyap',
      jobTitle: 'Founder & CEO',
      phone: '+91-9810011001',
      isOwner: true,
      isActive: true,
      organisationId: orgA.id,
    },
  });

  await prisma.organisation.update({
    where: { id: orgA.id },
    data: { ownerId: saumya.id },
  });

  const neha = await prisma.user.create({
    data: {
      email: 'neha.verma@acmecloud.in',
      passwordHash,
      firstName: 'Neha',
      lastName: 'Verma',
      jobTitle: 'Sales Manager',
      phone: '+91-9810011002',
      isOwner: false,
      isActive: true,
      organisationId: orgA.id,
      roleId: managerRole.id,
    },
  });

  const amit = await prisma.user.create({
    data: {
      email: 'amit.kumar@acmecloud.in',
      passwordHash,
      firstName: 'Amit',
      lastName: 'Kumar',
      jobTitle: 'Senior Sales Representative',
      phone: '+91-9810011003',
      isOwner: false,
      isActive: true,
      organisationId: orgA.id,
      roleId: seniorCallerRole.id,
    },
  });

  const priya = await prisma.user.create({
    data: {
      email: 'priya.singh@acmecloud.in',
      passwordHash,
      firstName: 'Priya',
      lastName: 'Singh',
      jobTitle: 'Junior Sales Associate',
      phone: '+91-9810011004',
      isOwner: false,
      isActive: true,
      organisationId: orgA.id,
      roleId: juniorCallerRole.id,
    },
  });

  await prisma.lead.createMany({
    data: [
      {
        firstName: 'Vikram',
        lastName: 'Malhotra',
        email: 'vikram.malhotra@finscale.io',
        phone: '+91-9820100101',
        companyName: 'FinScale Technologies',
        jobTitle: 'VP Engineering',
        source: LeadSource.LINKEDIN,
        status: LeadStatus.QUALIFIED,
        priority: LeadPriority.HIGH,
        description: 'Interested in enterprise multi-region deployment.',
        organisationId: orgA.id,
        assignedToId: amit.id,
      },
      {
        firstName: 'Sneha',
        lastName: 'Patel',
        email: 'sneha.patel@retailpulse.com',
        phone: '+91-9820100102',
        companyName: 'RetailPulse India',
        jobTitle: 'Head of Operations',
        source: LeadSource.WEBSITE,
        status: LeadStatus.NEW,
        priority: LeadPriority.HIGH,
        description: 'Requested product demo for 120 seats.',
        organisationId: orgA.id,
        assignedToId: amit.id,
      },
      {
        firstName: 'Karan',
        lastName: 'Mehta',
        email: 'karan.mehta@cloudworks.co',
        phone: '+91-9820100103',
        companyName: 'CloudWorks Systems',
        jobTitle: 'CTO',
        source: LeadSource.REFERRAL,
        status: LeadStatus.CONVERTED,
        priority: LeadPriority.HIGH,
        description: 'Signed annual contract for 50 users.',
        organisationId: orgA.id,
        assignedToId: amit.id,
      },
      {
        firstName: 'Ananya',
        lastName: 'Iyer',
        email: 'ananya.iyer@medbridge.org',
        phone: '+91-9820100104',
        companyName: 'MedBridge Health',
        jobTitle: 'IT Director',
        source: LeadSource.EMAIL_CAMPAIGN,
        status: LeadStatus.CONTACTED,
        priority: LeadPriority.MEDIUM,
        description: 'Follow-up call scheduled for Thursday.',
        organisationId: orgA.id,
        assignedToId: amit.id,
      },
      {
        firstName: 'Devansh',
        lastName: 'Kulkarni',
        email: 'devansh.k@logisticsone.in',
        phone: '+91-9820100105',
        companyName: 'LogisticsOne',
        jobTitle: 'Procurement Lead',
        source: LeadSource.COLD_CALL,
        status: LeadStatus.LOST,
        priority: LeadPriority.LOW,
        description: 'Deferred budget to next fiscal quarter.',
        organisationId: orgA.id,
        assignedToId: amit.id,
      },
      {
        firstName: 'Meera',
        lastName: 'Nair',
        email: 'meera.nair@eduspark.edu',
        phone: '+91-9820100106',
        companyName: 'EduSpark Learning',
        jobTitle: 'Operations Manager',
        source: LeadSource.WEBSITE,
        status: LeadStatus.NEW,
        priority: LeadPriority.MEDIUM,
        description: 'Downloaded pricing brochure and asked for callback.',
        organisationId: orgA.id,
        assignedToId: priya.id,
      },
      {
        firstName: 'Siddharth',
        lastName: 'Joshi',
        email: 'siddharth.joshi@bluepebble.io',
        phone: '+91-9820100107',
        companyName: 'BluePebble Analytics',
        jobTitle: 'Product Lead',
        source: LeadSource.LINKEDIN,
        status: LeadStatus.CONTACTED,
        priority: LeadPriority.HIGH,
        description: 'Evaluating security compliance and RBAC controls.',
        organisationId: orgA.id,
        assignedToId: priya.id,
      },
      {
        firstName: 'Pooja',
        lastName: 'Deshmukh',
        email: 'pooja@greengrid.co.in',
        phone: '+91-9820100108',
        companyName: 'GreenGrid Energy',
        jobTitle: 'Business Analyst',
        source: LeadSource.PARTNER,
        status: LeadStatus.QUALIFIED,
        priority: LeadPriority.MEDIUM,
        description: 'Technical walkthrough completed.',
        organisationId: orgA.id,
        assignedToId: priya.id,
      },
      {
        firstName: 'Arjun',
        lastName: 'Reddy',
        email: 'arjun.reddy@zenithinfra.com',
        phone: '+91-9820100109',
        companyName: 'Zenith Infra',
        jobTitle: 'Director of Sales',
        source: LeadSource.REFERRAL,
        status: LeadStatus.CONVERTED,
        priority: LeadPriority.HIGH,
        description: 'Closed Q4 expansion package.',
        organisationId: orgA.id,
        assignedToId: neha.id,
      },
      {
        firstName: 'Ritu',
        lastName: 'Bhatia',
        email: 'ritu.bhatia@brightmedia.in',
        phone: '+91-9820100110',
        companyName: 'BrightMedia Agency',
        jobTitle: 'Managing Partner',
        source: LeadSource.EMAIL_CAMPAIGN,
        status: LeadStatus.NEW,
        priority: LeadPriority.LOW,
        description: 'Inbound inquiry from newsletter.',
        organisationId: orgA.id,
        assignedToId: neha.id,
      },
      {
        firstName: 'Tarun',
        lastName: 'Khanna',
        email: 'tarun.khanna@veritasbank.in',
        phone: '+91-9820100111',
        companyName: 'Veritas FinServe',
        jobTitle: 'CISO',
        source: LeadSource.PARTNER,
        status: LeadStatus.QUALIFIED,
        priority: LeadPriority.HIGH,
        description: 'Needs custom role templates for compliance audit.',
        organisationId: orgA.id,
        assignedToId: saumya.id,
      },
      {
        firstName: 'Nisha',
        lastName: 'Agarwal',
        email: 'nisha.agarwal@swiftpay.io',
        phone: '+91-9820100112',
        companyName: 'SwiftPay Digital',
        jobTitle: 'Growth Lead',
        source: LeadSource.OTHER,
        status: LeadStatus.CONTACTED,
        priority: LeadPriority.MEDIUM,
        description: 'Initial discovery completed.',
        organisationId: orgA.id,
        assignedToId: null,
      },
    ],
  });

  // =========================================================
  // ORGANISATION B: NovaFin Solutions
  // =========================================================
  const orgB = await prisma.organisation.create({
    data: {
      name: 'NovaFin Solutions',
    },
  });

  const orgBSalesRole = await createRoleWithPermissions(
    orgB.id,
    'Sales Representative',
    'Standard sales representative with access to assigned leads.',
    LeadVisibility.ASSIGNED_ONLY,
    ['leads.view', 'leads.create', 'leads.edit', 'leads.export'],
  );

  const ankit = await prisma.user.create({
    data: {
      email: 'ankit.gupta@novafin.in',
      passwordHash,
      firstName: 'Ankit',
      lastName: 'Gupta',
      jobTitle: 'Managing Director',
      phone: '+91-9830022001',
      isOwner: true,
      isActive: true,
      organisationId: orgB.id,
    },
  });

  await prisma.organisation.update({
    where: { id: orgB.id },
    data: { ownerId: ankit.id },
  });

  const rohan = await prisma.user.create({
    data: {
      email: 'rohan.das@novafin.in',
      passwordHash,
      firstName: 'Rohan',
      lastName: 'Das',
      jobTitle: 'Account Executive',
      phone: '+91-9830022002',
      isOwner: false,
      isActive: true,
      organisationId: orgB.id,
      roleId: orgBSalesRole.id,
    },
  });

  await prisma.lead.createMany({
    data: [
      {
        firstName: 'Kabir',
        lastName: 'Bose',
        email: 'kabir.bose@easterncorp.in',
        phone: '+91-9831033001',
        companyName: 'Eastern Corp',
        jobTitle: 'Finance Controller',
        source: LeadSource.LINKEDIN,
        status: LeadStatus.QUALIFIED,
        priority: LeadPriority.HIGH,
        description: 'NovaFin enterprise wealth portal inquiry.',
        organisationId: orgB.id,
        assignedToId: rohan.id,
      },
      {
        firstName: 'Tanvi',
        lastName: 'Sen',
        email: 'tanvi.sen@apexwealth.co',
        phone: '+91-9831033002',
        companyName: 'Apex Wealth',
        jobTitle: 'Partner',
        source: LeadSource.REFERRAL,
        status: LeadStatus.NEW,
        priority: LeadPriority.MEDIUM,
        description: 'Referred by board advisor.',
        organisationId: orgB.id,
        assignedToId: rohan.id,
      },
      {
        firstName: 'Harsh',
        lastName: 'Vardhan',
        email: 'harsh.v@meridiantrade.in',
        phone: '+91-9831033003',
        companyName: 'Meridian Trade',
        jobTitle: 'Director',
        source: LeadSource.WEBSITE,
        status: LeadStatus.CONVERTED,
        priority: LeadPriority.HIGH,
        description: 'Onboarded to NovaFin Pro tier.',
        organisationId: orgB.id,
        assignedToId: ankit.id,
      },
      {
        firstName: 'Sanya',
        lastName: 'Kapoor',
        email: 'sanya.kapoor@induscap.com',
        phone: '+91-9831033004',
        companyName: 'Indus Capital',
        jobTitle: 'VP Investments',
        source: LeadSource.COLD_CALL,
        status: LeadStatus.LOST,
        priority: LeadPriority.LOW,
        description: 'Chose in-house solution.',
        organisationId: orgB.id,
        assignedToId: ankit.id,
      },
    ],
  });

  console.log('Seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed error:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
