import { Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { PrismaService } from '../prisma/prisma.service';
import { UpdateOrganisationDto } from './dto/update-organisation.dto';

@Injectable()
export class OrganisationsService {
  constructor(private readonly prisma: PrismaService) {}

  async getCurrent(user: AuthenticatedUser) {
    const org = await this.prisma.organisation.findUnique({
      where: { id: user.organisationId },
      include: {
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            users: true,
            roles: true,
            leads: true,
          },
        },
      },
    });

    if (!org) {
      throw new NotFoundException('Organisation not found');
    }

    return org;
  }

  async updateCurrent(user: AuthenticatedUser, dto: UpdateOrganisationDto) {
    return this.prisma.organisation.update({
      where: { id: user.organisationId },
      data: {
        name: dto.name.trim(),
      },
      include: {
        owner: {
          select: {
            id: true,
            firstName: true,
            lastName: true,
            email: true,
          },
        },
        _count: {
          select: {
            users: true,
            roles: true,
            leads: true,
          },
        },
      },
    });
  }
}
