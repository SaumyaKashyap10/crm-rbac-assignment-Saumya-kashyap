import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  LeadPriority,
  LeadSource,
  LeadStatus,
  LeadVisibility,
  Prisma,
} from '@prisma/client';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { sanitizeCsvCell } from '../common/utils/csv.util';
import { buildLeadScopeWhere } from '../common/utils/tenant-scope.util';
import { PERMISSION_KEYS } from '../permissions/permission-registry';
import { PrismaService } from '../prisma/prisma.service';
import {
  AssignLeadDto,
  CreateLeadDto,
  LeadSortField,
  QueryLeadsDto,
  UpdateLeadDto,
} from './dto/lead.dto';

const ALLOWED_SORT_FIELDS = new Set<LeadSortField>([
  'createdAt',
  'updatedAt',
  'firstName',
  'lastName',
  'companyName',
  'status',
  'priority',
]);

@Injectable()
export class LeadsService {
  constructor(private readonly prisma: PrismaService) {}

  private buildFilterWhere(query: QueryLeadsDto): Prisma.LeadWhereInput {
    const filter: Prisma.LeadWhereInput = {};

    if (query.status) {
      filter.status = query.status;
    }
    if (query.priority) {
      filter.priority = query.priority;
    }
    if (query.assignedToId) {
      filter.assignedToId = query.assignedToId;
    }

    if (query.search && query.search.trim()) {
      const q = query.search.trim();
      filter.OR = [
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { companyName: { contains: q, mode: 'insensitive' } },
        { phone: { contains: q, mode: 'insensitive' } },
      ];
    }

    return filter;
  }

  private async verifyAssigneeInOrg(
    organisationId: string,
    assignedToId: string,
  ): Promise<void> {
    const assignee = await this.prisma.user.findFirst({
      where: {
        id: assignedToId,
        organisationId,
      },
      select: { id: true, isActive: true },
    });

    if (!assignee) {
      throw new BadRequestException(
        'Assigned team member does not belong to your organisation',
      );
    }

    if (!assignee.isActive) {
      throw new BadRequestException(
        'Cannot assign a lead to a deactivated team member',
      );
    }
  }

  private canAssign(user: AuthenticatedUser): boolean {
    return (
      user.isOwner || user.permissions.includes(PERMISSION_KEYS.LEADS_ASSIGN)
    );
  }

  async findAll(user: AuthenticatedUser, query: QueryLeadsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const skip = (page - 1) * limit;

    const sortField: LeadSortField =
      query.sortBy && ALLOWED_SORT_FIELDS.has(query.sortBy)
        ? query.sortBy
        : 'createdAt';
    const sortOrder: Prisma.SortOrder =
      query.sortOrder === 'asc' ? 'asc' : 'desc';

    const where = buildLeadScopeWhere(user, this.buildFilterWhere(query));

    const [items, total] = await this.prisma.$transaction([
      this.prisma.lead.findMany({
        where,
        include: {
          assignedTo: {
            select: {
              id: true,
              firstName: true,
              lastName: true,
              email: true,
              jobTitle: true,
            },
          },
        },
        orderBy: { [sortField]: sortOrder },
        skip,
        take: limit,
      }),
      this.prisma.lead.count({ where }),
    ]);

    return {
      items,
      total,
      page,
      limit,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    };
  }

  async findOne(user: AuthenticatedUser, id: string) {
    const lead = await this.prisma.lead.findFirst({
      where: buildLeadScopeWhere(user, { id }),
      include: {
        assignedTo: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            jobTitle: true,
          },
        },
      },
    });

    if (!lead) {
      throw new NotFoundException('Lead not found');
    }

    return lead;
  }

  async create(user: AuthenticatedUser, dto: CreateLeadDto) {
    const email = dto.email.trim().toLowerCase();

    const duplicate = await this.prisma.lead.findFirst({
      where: {
        organisationId: user.organisationId,
        email,
      },
      select: { id: true },
    });

    if (duplicate) {
      throw new ConflictException(
        `A lead with email "${email}" already exists in your organisation`,
      );
    }

    let resolvedAssigneeId: string | null = dto.assignedToId ?? null;

    if (resolvedAssigneeId) {
      if (resolvedAssigneeId !== user.id && !this.canAssign(user)) {
        throw new ForbiddenException(
          'You do not have permission to assign leads to other team members',
        );
      }
      await this.verifyAssigneeInOrg(user.organisationId, resolvedAssigneeId);
    } else if (
      !user.isOwner &&
      user.leadVisibility === LeadVisibility.ASSIGNED_ONLY
    ) {
      // Auto-assign to creator when role visibility is ASSIGNED_ONLY so they retain access
      resolvedAssigneeId = user.id;
    }

    return this.prisma.lead.create({
      data: {
        firstName: dto.firstName.trim(),
        lastName: dto.lastName.trim(),
        email,
        phone: dto.phone?.trim() || null,
        companyName: dto.companyName?.trim() || null,
        jobTitle: dto.jobTitle?.trim() || null,
        source: dto.source ?? LeadSource.WEBSITE,
        status: dto.status ?? LeadStatus.NEW,
        priority: dto.priority ?? LeadPriority.MEDIUM,
        description: dto.description?.trim() || null,
        organisationId: user.organisationId,
        assignedToId: resolvedAssigneeId,
      },
      include: {
        assignedTo: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            jobTitle: true,
          },
        },
      },
    });
  }

  async update(user: AuthenticatedUser, id: string, dto: UpdateLeadDto) {
    const existing = await this.prisma.lead.findFirst({
      where: buildLeadScopeWhere(user, { id }),
    });

    if (!existing) {
      throw new NotFoundException('Lead not found');
    }

    let normalizedEmail: string | undefined;
    if (dto.email !== undefined) {
      normalizedEmail = dto.email.trim().toLowerCase();
      if (normalizedEmail !== existing.email) {
        const duplicate = await this.prisma.lead.findFirst({
          where: {
            organisationId: user.organisationId,
            email: normalizedEmail,
            id: { not: id },
          },
          select: { id: true },
        });
        if (duplicate) {
          throw new ConflictException(
            `Another lead with email "${normalizedEmail}" already exists in your organisation`,
          );
        }
      }
    }

    if (
      dto.assignedToId !== undefined &&
      dto.assignedToId !== existing.assignedToId
    ) {
      if (!this.canAssign(user)) {
        throw new ForbiddenException(
          'You do not have permission to reassign leads',
        );
      }
      if (dto.assignedToId !== null) {
        await this.verifyAssigneeInOrg(user.organisationId, dto.assignedToId);
      }
    }

    return this.prisma.lead.update({
      where: { id },
      data: {
        ...(dto.firstName !== undefined
          ? { firstName: dto.firstName.trim() }
          : {}),
        ...(dto.lastName !== undefined
          ? { lastName: dto.lastName.trim() }
          : {}),
        ...(normalizedEmail !== undefined ? { email: normalizedEmail } : {}),
        ...(dto.phone !== undefined ? { phone: dto.phone.trim() || null } : {}),
        ...(dto.companyName !== undefined
          ? { companyName: dto.companyName.trim() || null }
          : {}),
        ...(dto.jobTitle !== undefined
          ? { jobTitle: dto.jobTitle.trim() || null }
          : {}),
        ...(dto.source !== undefined ? { source: dto.source } : {}),
        ...(dto.status !== undefined ? { status: dto.status } : {}),
        ...(dto.priority !== undefined ? { priority: dto.priority } : {}),
        ...(dto.description !== undefined
          ? { description: dto.description.trim() || null }
          : {}),
        ...(dto.assignedToId !== undefined
          ? { assignedToId: dto.assignedToId }
          : {}),
      },
      include: {
        assignedTo: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            jobTitle: true,
          },
        },
      },
    });
  }

  async assign(user: AuthenticatedUser, id: string, dto: AssignLeadDto) {
    const existing = await this.prisma.lead.findFirst({
      where: buildLeadScopeWhere(user, { id }),
    });

    if (!existing) {
      throw new NotFoundException('Lead not found');
    }

    if (dto.assignedToId) {
      await this.verifyAssigneeInOrg(user.organisationId, dto.assignedToId);
    }

    return this.prisma.lead.update({
      where: { id },
      data: {
        assignedToId: dto.assignedToId ?? null,
      },
      include: {
        assignedTo: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
            jobTitle: true,
          },
        },
      },
    });
  }

  async remove(user: AuthenticatedUser, id: string) {
    const existing = await this.prisma.lead.findFirst({
      where: buildLeadScopeWhere(user, { id }),
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundException('Lead not found');
    }

    await this.prisma.lead.delete({
      where: { id },
    });

    return { deleted: true, id };
  }

  async exportCsv(
    user: AuthenticatedUser,
    query: QueryLeadsDto,
  ): Promise<string> {
    const where = buildLeadScopeWhere(user, this.buildFilterWhere(query));

    const leads = await this.prisma.lead.findMany({
      where,
      include: {
        assignedTo: {
          select: {
            firstName: true,
            lastName: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });

    const headers = [
      'Lead ID',
      'First Name',
      'Last Name',
      'Email',
      'Phone',
      'Company Name',
      'Job Title',
      'Source',
      'Status',
      'Priority',
      'Assigned To',
      'Assigned Email',
      'Description',
      'Created At',
      'Updated At',
    ];

    const rows = leads.map((lead) => [
      sanitizeCsvCell(lead.id),
      sanitizeCsvCell(lead.firstName),
      sanitizeCsvCell(lead.lastName),
      sanitizeCsvCell(lead.email),
      sanitizeCsvCell(lead.phone),
      sanitizeCsvCell(lead.companyName),
      sanitizeCsvCell(lead.jobTitle),
      sanitizeCsvCell(lead.source),
      sanitizeCsvCell(lead.status),
      sanitizeCsvCell(lead.priority),
      sanitizeCsvCell(
        lead.assignedTo
          ? `${lead.assignedTo.firstName} ${lead.assignedTo.lastName}`
          : 'Unassigned',
      ),
      sanitizeCsvCell(lead.assignedTo?.email ?? ''),
      sanitizeCsvCell(lead.description),
      sanitizeCsvCell(lead.createdAt.toISOString()),
      sanitizeCsvCell(lead.updatedAt.toISOString()),
    ]);

    return [headers.join(','), ...rows.map((r) => r.join(','))].join('\r\n');
  }
}
