import { Injectable } from '@nestjs/common';
import { LeadPriority, LeadSource, LeadStatus } from '@prisma/client';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { buildLeadScopeWhere } from '../common/utils/tenant-scope.util';
import { PERMISSION_KEYS } from '../permissions/permission-registry';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class DashboardService {
  constructor(private readonly prisma: PrismaService) {}

  async getSummary(user: AuthenticatedUser) {
    const canViewLeads =
      user.isOwner || user.permissions.includes(PERMISSION_KEYS.LEADS_VIEW);
    const canViewTeam =
      user.isOwner || user.permissions.includes(PERMISSION_KEYS.TEAM_VIEW);

    let leadStats = {
      totalLeads: 0,
      newLeads: 0,
      contactedLeads: 0,
      qualifiedLeads: 0,
      convertedLeads: 0,
      lostLeads: 0,
    };

    let statusDistribution: Array<{ status: LeadStatus; count: number }> = [];
    let sourceDistribution: Array<{ source: LeadSource; count: number }> = [];
    let priorityDistribution: Array<{ priority: LeadPriority; count: number }> =
      [];
    let recentLeads: Array<{
      id: string;
      firstName: string;
      lastName: string;
      email: string;
      companyName: string | null;
      status: LeadStatus;
      priority: LeadPriority;
      source: LeadSource;
      createdAt: Date;
      assignedTo: {
        id: string;
        firstName: string;
        lastName: string;
      } | null;
    }> = [];

    if (canViewLeads) {
      const scopeWhere = buildLeadScopeWhere(user);

      const [statusGroups, sourceGroups, priorityGroups, totalLeads, recent] =
        await this.prisma.$transaction([
          this.prisma.lead.groupBy({
            by: ['status'],
            where: scopeWhere,
            _count: { _all: true },
            orderBy: { status: 'asc' },
          }),
          this.prisma.lead.groupBy({
            by: ['source'],
            where: scopeWhere,
            _count: { _all: true },
            orderBy: { source: 'asc' },
          }),
          this.prisma.lead.groupBy({
            by: ['priority'],
            where: scopeWhere,
            _count: { _all: true },
            orderBy: { priority: 'asc' },
          }),
          this.prisma.lead.count({ where: scopeWhere }),
          this.prisma.lead.findMany({
            where: scopeWhere,
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              companyName: true,
              status: true,
              priority: true,
              source: true,
              createdAt: true,
              assignedTo: {
                select: {
                  id: true,
                  firstName: true,
                  lastName: true,
                },
              },
            },
            orderBy: { createdAt: 'desc' },
            take: 5,
          }),
        ]);

      const countOf = (g: { _count?: boolean | { _all?: number } | null }) =>
        typeof g._count === 'object' && g._count !== null
          ? (g._count._all ?? 0)
          : 0;

      const statusMap = new Map<LeadStatus, number>();
      for (const row of statusGroups) {
        statusMap.set(row.status, countOf(row));
      }

      leadStats = {
        totalLeads,
        newLeads: statusMap.get(LeadStatus.NEW) ?? 0,
        contactedLeads: statusMap.get(LeadStatus.CONTACTED) ?? 0,
        qualifiedLeads: statusMap.get(LeadStatus.QUALIFIED) ?? 0,
        convertedLeads: statusMap.get(LeadStatus.CONVERTED) ?? 0,
        lostLeads: statusMap.get(LeadStatus.LOST) ?? 0,
      };

      statusDistribution = Object.values(LeadStatus).map((status) => ({
        status,
        count: statusMap.get(status) ?? 0,
      }));

      const sourceMap = new Map<LeadSource, number>();
      for (const row of sourceGroups) {
        sourceMap.set(row.source, countOf(row));
      }
      sourceDistribution = Object.values(LeadSource)
        .map((source) => ({
          source,
          count: sourceMap.get(source) ?? 0,
        }))
        .filter((item) => item.count > 0);

      const priorityMap = new Map<LeadPriority, number>();
      for (const row of priorityGroups) {
        priorityMap.set(row.priority, countOf(row));
      }
      priorityDistribution = Object.values(LeadPriority).map((priority) => ({
        priority,
        count: priorityMap.get(priority) ?? 0,
      }));

      recentLeads = recent;
    }

    let teamActivity: {
      totalMembers: number;
      activeMembers: number;
      members: Array<{
        id: string;
        firstName: string;
        lastName: string;
        roleName: string;
        isActive: boolean;
        assignedLeadsCount: number;
      }>;
    } | null = null;

    if (canViewTeam) {
      const members = await this.prisma.user.findMany({
        where: { organisationId: user.organisationId },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          isOwner: true,
          isActive: true,
          role: { select: { name: true } },
          _count: {
            select: {
              assignedLeads: canViewLeads
                ? { where: buildLeadScopeWhere(user) }
                : false,
            },
          },
        },
        orderBy: [{ isOwner: 'desc' }, { firstName: 'asc' }],
      });

      teamActivity = {
        totalMembers: members.length,
        activeMembers: members.filter((m) => m.isActive).length,
        members: members.map((m) => ({
          id: m.id,
          firstName: m.firstName,
          lastName: m.lastName,
          roleName: m.isOwner
            ? 'Organisation Owner'
            : (m.role?.name ?? 'Unassigned'),
          isActive: m.isActive,
          assignedLeadsCount: canViewLeads ? (m._count.assignedLeads ?? 0) : 0,
        })),
      };
    }

    return {
      canViewLeads,
      canViewTeam,
      leadVisibility: user.leadVisibility,
      leadStats,
      statusDistribution,
      sourceDistribution,
      priorityDistribution,
      recentLeads,
      teamActivity,
    };
  }
}
