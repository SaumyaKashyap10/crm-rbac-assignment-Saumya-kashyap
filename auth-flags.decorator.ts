import { SetMetadata } from '@nestjs/common';

export const REQUIRE_OWNER_KEY = 'require_owner';
export const RequireOwner = () => SetMetadata(REQUIRE_OWNER_KEY, true);

export const IS_PUBLIC_KEY = 'is_public';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

export const RAW_RESPONSE_KEY = 'raw_response';
export const RawResponse = () => SetMetadata(RAW_RESPONSE_KEY, true);
