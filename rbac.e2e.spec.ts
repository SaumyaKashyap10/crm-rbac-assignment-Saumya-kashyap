import { INestApplication, ValidationPipe } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import * as request from 'supertest';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/prisma/prisma.service';

describe('LeadZam CRM RBAC, Multi-Tenancy & Security (e2e)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let jwtService: JwtService;

  let orgAOwnerToken: string;
  let orgAManagerToken: string;
  let orgASeniorToken: string;
  let orgAJuniorToken: string;
  let orgBOwnerToken: string;
  let orgBSalesToken: string;

  let orgAId: string;
  let orgBId: string;
  let saumyaId: string;
  let priyaId: string;
  let amitId: string;
  let rohanId: string;

  const loginAs = async (email: string, password = 'Password@123') => {
    return request(app.getHttpServer())
      .post('/api/auth/login')
      .send({ email, password });
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    prisma = app.get(PrismaService);
    jwtService = app.get(JwtService);

    const saumyaRes = await loginAs('saumya.kashyap@acmecloud.in');
    expect(saumyaRes.status).toBe(200);
    orgAOwnerToken = saumyaRes.body.data.accessToken;
    orgAId = saumyaRes.body.data.user.organisationId;
    saumyaId = saumyaRes.body.data.user.id;

    const nehaRes = await loginAs('neha.verma@acmecloud.in');
    orgAManagerToken = nehaRes.body.data.accessToken;

    const amitRes = await loginAs('amit.kumar@acmecloud.in');
    orgASeniorToken = amitRes.body.data.accessToken;
    amitId = amitRes.body.data.user.id;

    const priyaRes = await loginAs('priya.singh@acmecloud.in');
    orgAJuniorToken = priyaRes.body.data.accessToken;
    priyaId = priyaRes.body.data.user.id;

    const ankitRes = await loginAs('ankit.gupta@novafin.in');
    orgBOwnerToken = ankitRes.body.data.accessToken;
    orgBId = ankitRes.body.data.user.organisationId;

    const rohanRes = await loginAs('rohan.das@novafin.in');
    orgBSalesToken = rohanRes.body.data.accessToken;
    rohanId = rohanRes.body.data.user.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('1. Valid login succeeds and returns JWT + user profile', async () => {
    const res = await loginAs('saumya.kashyap@acmecloud.in');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.accessToken).toBeDefined();
    expect(res.body.data.user.email).toBe('saumya.kashyap@acmecloud.in');
    expect(res.body.data.user.isOwner).toBe(true);
  });

  it('2. Invalid login fails with 401', async () => {
    const res = await loginAs('saumya.kashyap@acmecloud.in', 'WrongPassword99');
    expect(res.status).toBe(401);
    expect(res.body.success).toBe(false);
  });

  it('3. Expired and invalid JWT tokens are rejected with 401', async () => {
    const expiredToken = await jwtService.signAsync(
      { sub: saumyaId, organisationId: orgAId },
      { expiresIn: '-10s' },
    );

    const expiredRes = await request(app.getHttpServer())
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${expiredToken}`);
    expect(expiredRes.status).toBe(401);

    const malformedRes = await request(app.getHttpServer())
      .get('/api/leads')
      .set('Authorization', 'Bearer invalid.jwt.token');
    expect(malformedRes.status).toBe(401);
  });

  it('4. Unauthenticated requests are rejected with 401', async () => {
    const leadsRes = await request(app.getHttpServer()).get('/api/leads');
    expect(leadsRes.status).toBe(401);

    const rolesRes = await request(app.getHttpServer()).get('/api/roles');
    expect(rolesRes.status).toBe(401);
  });

  it('5. User without leads.create cannot create leads (403)', async () => {
    const res = await request(app.getHttpServer())
      .post('/api/leads')
      .set('Authorization', `Bearer ${orgAJuniorToken}`)
      .send({
        firstName: 'Test',
        lastName: 'Lead',
        email: 'blocked-create@example.com',
      });
    expect(res.status).toBe(403);
  });

  it('6. User without leads.edit cannot update leads (403)', async () => {
    const readOnlyRoleRes = await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({
        name: 'Read Only Viewer',
        leadVisibility: 'ASSIGNED_ONLY',
        permissions: ['leads.view'],
      });
    expect(readOnlyRoleRes.status).toBe(201);
    const readOnlyRoleId = readOnlyRoleRes.body.data.id;

    const priyaBefore = await prisma.user.findUniqueOrThrow({
      where: { id: priyaId },
    });
    const originalRoleId = priyaBefore.roleId!;

    try {
      await request(app.getHttpServer())
        .patch(`/api/team/${priyaId}/role`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`)
        .send({ roleId: readOnlyRoleId });

      const priyaLead = await prisma.lead.findFirstOrThrow({
        where: { organisationId: orgAId, assignedToId: priyaId },
      });

      const editRes = await request(app.getHttpServer())
        .patch(`/api/leads/${priyaLead.id}`)
        .set('Authorization', `Bearer ${orgAJuniorToken}`)
        .send({ firstName: 'BlockedEdit' });
      expect(editRes.status).toBe(403);
    } finally {
      await request(app.getHttpServer())
        .patch(`/api/team/${priyaId}/role`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`)
        .send({ roleId: originalRoleId });
      await request(app.getHttpServer())
        .delete(`/api/roles/${readOnlyRoleId}`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`);
    }
  });

  it('7. User without leads.delete cannot delete leads (403)', async () => {
    const priyaLead = await prisma.lead.findFirstOrThrow({
      where: { organisationId: orgAId, assignedToId: priyaId },
    });

    const res = await request(app.getHttpServer())
      .delete(`/api/leads/${priyaLead.id}`)
      .set('Authorization', `Bearer ${orgAJuniorToken}`);
    expect(res.status).toBe(403);
  });

  it('8. User without leads.export cannot export leads (403)', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/leads/export')
      .set('Authorization', `Bearer ${orgASeniorToken}`);
    expect(res.status).toBe(403);
  });

  it('9. Assigned-only user cannot access another user lead (IDOR blocked with 404)', async () => {
    const amitLead = await prisma.lead.findFirstOrThrow({
      where: { organisationId: orgAId, assignedToId: amitId },
    });

    const listRes = await request(app.getHttpServer())
      .get('/api/leads?limit=50')
      .set('Authorization', `Bearer ${orgAJuniorToken}`);
    expect(listRes.status).toBe(200);
    const ids = listRes.body.data.items.map((l: { id: string }) => l.id);
    expect(ids).not.toContain(amitLead.id);

    const detailRes = await request(app.getHttpServer())
      .get(`/api/leads/${amitLead.id}`)
      .set('Authorization', `Bearer ${orgAJuniorToken}`);
    expect(detailRes.status).toBe(404);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/leads/${amitLead.id}`)
      .set('Authorization', `Bearer ${orgAJuniorToken}`)
      .send({ firstName: 'Tampered' });
    expect(patchRes.status).toBe(404);
  });

  it('10. All-leads user (Manager) can access all organisation leads', async () => {
    const totalOrgALeads = await prisma.lead.count({
      where: { organisationId: orgAId },
    });

    const res = await request(app.getHttpServer())
      .get('/api/leads?limit=50')
      .set('Authorization', `Bearer ${orgAManagerToken}`);
    expect(res.status).toBe(200);
    expect(res.body.data.total).toBe(totalOrgALeads);
  });

  it('11. Organisation A cannot access Organisation B leads', async () => {
    const orgBLead = await prisma.lead.findFirstOrThrow({
      where: { organisationId: orgBId },
    });

    const detailRes = await request(app.getHttpServer())
      .get(`/api/leads/${orgBLead.id}`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    expect(detailRes.status).toBe(404);

    const listRes = await request(app.getHttpServer())
      .get('/api/leads?limit=50')
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    const ids = listRes.body.data.items.map((l: { id: string }) => l.id);
    expect(ids).not.toContain(orgBLead.id);
  });

  it('12. Organisation A cannot access Organisation B roles', async () => {
    const orgBRole = await prisma.role.findFirstOrThrow({
      where: { organisationId: orgBId },
    });

    const roleRes = await request(app.getHttpServer())
      .get(`/api/roles/${orgBRole.id}`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    expect(roleRes.status).toBe(404);

    const rolesListRes = await request(app.getHttpServer())
      .get('/api/roles')
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    const roleIds = rolesListRes.body.data.map((r: { id: string }) => r.id);
    expect(roleIds).not.toContain(orgBRole.id);
  });

  it('13. User cannot assign themselves additional permissions or manage roles', async () => {
    const rolesRes = await request(app.getHttpServer())
      .get('/api/roles')
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    const managerRole = rolesRes.body.data.find(
      (r: { name: string }) => r.name === 'Manager',
    );

    const selfAssignRes = await request(app.getHttpServer())
      .patch(`/api/team/${priyaId}/role`)
      .set('Authorization', `Bearer ${orgAJuniorToken}`)
      .send({ roleId: managerRole.id });
    expect(selfAssignRes.status).toBe(403);

    const createRoleRes = await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${orgAManagerToken}`)
      .send({
        name: 'Rogue Admin',
        leadVisibility: 'ALL_ORG',
        permissions: ['leads.view'],
      });
    expect(createRoleRes.status).toBe(403);
  });

  it('14. Owner privilege protection blocks ownerOnly permissions in custom roles & owner modification', async () => {
    // Reject creating a custom role with owner-protected permission keys
    const createProtectedRes = await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({
        name: 'Privilege Escalation Role',
        leadVisibility: 'ALL_ORG',
        permissions: ['leads.view', 'roles.create', 'team.assign_roles'],
      });
    expect(createProtectedRes.status).toBe(403);

    // Reject impersonating Organisation Owner role name
    const impersonateRes = await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({
        name: 'Organisation Owner',
        leadVisibility: 'ALL_ORG',
        permissions: ['leads.view'],
      });
    expect(impersonateRes.status).toBe(400);

    // Owner cannot be deactivated or deleted
    const deactivateOwnerRes = await request(app.getHttpServer())
      .patch(`/api/team/${saumyaId}/status`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({ isActive: false });
    expect(deactivateOwnerRes.status).toBe(403);

    // Client-supplied organisationId / isOwner fields are rejected
    const forgedTenantRes = await request(app.getHttpServer())
      .post('/api/leads')
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({
        firstName: 'Forged',
        lastName: 'Tenant',
        email: 'forged@example.com',
        organisationId: orgBId,
      });
    expect(forgedTenantRes.status).toBe(400);
  });

  it('15. Custom role creation, assignment & dynamic permission updates affect subsequent requests', async () => {
    const createRoleRes = await request(app.getHttpServer())
      .post('/api/roles')
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({
        name: 'Custom Outbound Specialist',
        description: 'Temporary custom role for E2E verification',
        leadVisibility: 'ASSIGNED_ONLY',
        permissions: ['leads.view', 'leads.create'],
      });
    expect(createRoleRes.status).toBe(201);
    const customRoleId = createRoleRes.body.data.id;

    const priyaBefore = await prisma.user.findUniqueOrThrow({
      where: { id: priyaId },
    });
    const originalRoleId = priyaBefore.roleId!;

    try {
      const assignRes = await request(app.getHttpServer())
        .patch(`/api/team/${priyaId}/role`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`)
        .send({ roleId: customRoleId });
      expect(assignRes.status).toBe(200);

      const createLeadRes = await request(app.getHttpServer())
        .post('/api/leads')
        .set('Authorization', `Bearer ${orgAJuniorToken}`)
        .send({
          firstName: 'Dynamic',
          lastName: 'Prospect',
          email: `dynamic.prospect.${Date.now()}@example.com`,
        });
      expect(createLeadRes.status).toBe(201);
      const createdLeadId = createLeadRes.body.data.id;

      const exportBefore = await request(app.getHttpServer())
        .get('/api/leads/export')
        .set('Authorization', `Bearer ${orgAJuniorToken}`);
      expect(exportBefore.status).toBe(403);

      const updateRoleRes = await request(app.getHttpServer())
        .patch(`/api/roles/${customRoleId}`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`)
        .send({
          permissions: [
            'leads.view',
            'leads.create',
            'leads.export',
            'leads.delete',
          ],
        });
      expect(updateRoleRes.status).toBe(200);

      const exportAfter = await request(app.getHttpServer())
        .get('/api/leads/export')
        .set('Authorization', `Bearer ${orgAJuniorToken}`);
      expect(exportAfter.status).toBe(200);
      expect(exportAfter.text).toContain('Lead ID,First Name,Last Name');

      const deleteAssignedRole = await request(app.getHttpServer())
        .delete(`/api/roles/${customRoleId}`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`);
      expect(deleteAssignedRole.status).toBe(409);

      const delLeadRes = await request(app.getHttpServer())
        .delete(`/api/leads/${createdLeadId}`)
        .set('Authorization', `Bearer ${orgAJuniorToken}`);
      expect(delLeadRes.status).toBe(200);
    } finally {
      await request(app.getHttpServer())
        .patch(`/api/team/${priyaId}/role`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`)
        .send({ roleId: originalRoleId });

      await request(app.getHttpServer())
        .delete(`/api/roles/${customRoleId}`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`);
    }
  });

  it('16. Lead assignment authorisation blocks unauthorised users and cross-org assignees', async () => {
    const priyaLead = await prisma.lead.findFirstOrThrow({
      where: { organisationId: orgAId, assignedToId: priyaId },
    });

    // Priya does not have leads.assign
    const unauthAssign = await request(app.getHttpServer())
      .patch(`/api/leads/${priyaLead.id}/assign`)
      .set('Authorization', `Bearer ${orgAJuniorToken}`)
      .send({ assignedToId: amitId });
    expect(unauthAssign.status).toBe(403);

    const unauthPatchAssign = await request(app.getHttpServer())
      .patch(`/api/leads/${priyaLead.id}`)
      .set('Authorization', `Bearer ${orgAJuniorToken}`)
      .send({ assignedToId: amitId });
    expect(unauthPatchAssign.status).toBe(403);

    // Owner cannot assign Org A lead to Org B employee (rohanId)
    const crossOrgAssign = await request(app.getHttpServer())
      .patch(`/api/leads/${priyaLead.id}/assign`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({ assignedToId: rohanId });
    expect(crossOrgAssign.status).toBe(400);
  });

  it('17. CSV export neutralises formula injection payloads and respects visibility/tenant scope', async () => {
    // Create temporary lead with malicious formula payloads in Org A
    const malEmail = `formula.test.${Date.now()}@example.com`;
    const malLeadRes = await request(app.getHttpServer())
      .post('/api/leads')
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({
        firstName: '=CMD("calc")',
        lastName: '@SUM(1,2)',
        email: malEmail,
        companyName: '  +EVIL_CORP, Inc.',
        description: 'Line 1 "quoted"\n-2+3',
      });
    expect(malLeadRes.status).toBe(201);
    const malLeadId = malLeadRes.body.data.id;

    try {
      const ownerExport = await request(app.getHttpServer())
        .get('/api/leads/export')
        .set('Authorization', `Bearer ${orgAOwnerToken}`);
      expect(ownerExport.status).toBe(200);
      expect(ownerExport.text).toContain('"\'=CMD(""calc"")"');
      expect(ownerExport.text).toContain('"\'@SUM(1,2)"');
      expect(ownerExport.text).toContain('"\'+EVIL_CORP, Inc."');
    } finally {
      await request(app.getHttpServer())
        .delete(`/api/leads/${malLeadId}`)
        .set('Authorization', `Bearer ${orgAOwnerToken}`);
    }

    // Rohan (Org B, ASSIGNED_ONLY, has leads.export)
    const rohanExport = await request(app.getHttpServer())
      .get('/api/leads/export')
      .set('Authorization', `Bearer ${orgBSalesToken}`);
    expect(rohanExport.status).toBe(200);
    expect(rohanExport.headers['content-type']).toContain('text/csv');
    expect(rohanExport.text).toContain('kabir.bose@easterncorp.in');
    expect(rohanExport.text).not.toContain('harsh.v@meridiantrade.in');
    expect(rohanExport.text).not.toContain('vikram.malhotra@finscale.io');
  });

  it('18. User cannot modify another organisation team members', async () => {
    const viewRes = await request(app.getHttpServer())
      .get(`/api/team/${rohanId}`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    expect(viewRes.status).toBe(404);

    const patchRes = await request(app.getHttpServer())
      .patch(`/api/team/${rohanId}`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`)
      .send({ firstName: 'Hacked' });
    expect(patchRes.status).toBe(404);

    const deleteRes = await request(app.getHttpServer())
      .delete(`/api/team/${rohanId}`)
      .set('Authorization', `Bearer ${orgAOwnerToken}`);
    expect(deleteRes.status).toBe(404);

    const orgBView = await request(app.getHttpServer())
      .get(`/api/team/${rohanId}`)
      .set('Authorization', `Bearer ${orgBOwnerToken}`);
    expect(orgBView.status).toBe(200);
    expect(orgBView.body.data.firstName).toBe('Rohan');
  });
});
