import { Body, Controller, Get, Patch } from '@nestjs/common';
import { RequireOwner } from '../common/decorators/auth-flags.decorator';
import { CurrentUser } from '../common/decorators/current-user.decorator';
import { RequirePermissions } from '../common/decorators/require-permissions.decorator';
import { AuthenticatedUser } from '../common/types/authenticated-user.interface';
import { PERMISSION_KEYS } from '../permissions/permission-registry';
import { UpdateOrganisationDto } from './dto/update-organisation.dto';
import { OrganisationsService } from './organisations.service';

@Controller('organisation')
export class OrganisationsController {
  constructor(private readonly organisationsService: OrganisationsService) {}

  @Get()
  @RequirePermissions(PERMISSION_KEYS.ORGANISATION_VIEW)
  getCurrent(@CurrentUser() user: AuthenticatedUser) {
    return this.organisationsService.getCurrent(user);
  }

  @Patch()
  @RequireOwner()
  @RequirePermissions(PERMISSION_KEYS.ORGANISATION_UPDATE)
  updateCurrent(
    @CurrentUser() user: AuthenticatedUser,
    @Body() dto: UpdateOrganisationDto,
  ) {
    return this.organisationsService.updateCurrent(user, dto);
  }
}
