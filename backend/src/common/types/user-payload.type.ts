export interface UserPayload {
  sub: string;          // user ID
  email: string;
  firstName: string;
  lastName: string;
  roles: string[];
  permissions: string[];
  assignedBranchIds: string[];
  isGlobalScope: boolean;
  iat?: number;
  exp?: number;
}
