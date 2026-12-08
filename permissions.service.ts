import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { PERMISSION_REGISTRY } from './permission-registry';

@Injectable()
export class PermissionsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit(): Promise<void> {
    await this.syncRegistry();
  }

  /**
   * Synchronises the static code permission registry into the database Permission table.
   * Ensures new permissions are always available without manual SQL edits.
   */
  async syncRegistry(): Promise<void> {
    for (const def of PERMISSION_REGISTRY) {
      await this.prisma.permission.upsert({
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
    }
  }

  async findAllGrouped() {
    const permissions = await this.prisma.permission.findMany({
      orderBy: [{ group: 'asc' }, { key: 'asc' }],
    });

    const grouped: Record<string, typeof permissions> = {
      LEADS: [],
      TEAM: [],
      ROLES: [],
      ORGANISATION: [],
    };

    for (const perm of permissions) {
      if (!grouped[perm.group]) {
        grouped[perm.group] = [];
      }
      grouped[perm.group].push(perm);
    }

    return {
      permissions,
      grouped,
    };
  }
}
