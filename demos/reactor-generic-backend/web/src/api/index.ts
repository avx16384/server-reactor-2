import http from './http';

export interface LoginRequest {
  username: string;
  password: string;
}

export interface RegisterRequest {
  tenant_name: string;
  tenant_display_name?: string;
  username: string;
  password: string;
  display_name?: string;
  email?: string;
}

export interface UserInfo {
  id: string;
  tenant_id: string;
  username: string;
  display_name?: string;
  email?: string;
  role: string;
  parent_id?: string;
}

export interface LoginResponse {
  token: string;
  user: UserInfo;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  message?: string;
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  page: number;
  page_size: number;
}

// ===== Auth API =====
export const authApi = {
  login: (data: LoginRequest) =>
    http.post<any, ApiResponse<LoginResponse>>('/auth/login', data),
  register: (data: RegisterRequest) =>
    http.post<any, ApiResponse<LoginResponse>>('/auth/register', data),
  getMe: () =>
    http.get<any, ApiResponse<UserInfo>>('/auth/me'),
};

// ===== Users API =====
export interface CreateUserRequest {
  username: string;
  password: string;
  display_name?: string;
  email?: string;
  role?: string;
  parent_id?: string;
}

export interface UpdateUserRequest {
  display_name?: string;
  email?: string;
  role?: string;
  parent_id?: string;
  is_active?: boolean;
}

export const usersApi = {
  list: (page = 1, pageSize = 20) =>
    http.get<any, ApiResponse<PaginatedResponse<UserInfo>>>('/users', { params: { page, page_size: pageSize } }),
  create: (data: CreateUserRequest) =>
    http.post<any, ApiResponse<UserInfo>>('/users', data),
  update: (id: string, data: UpdateUserRequest) =>
    http.put<any, ApiResponse<string>>(`/users/${id}`, data),
  delete: (id: string) =>
    http.delete<any, ApiResponse<string>>(`/users/${id}`),
  getSubordinates: (id: string) =>
    http.get<any, ApiResponse<UserInfo[]>>(`/users/${id}/subordinates`),
};

// ===== Groups API =====
export interface UserGroup {
  id: string;
  tenant_id: string;
  name: string;
  description?: string;
  created_at: string;
  updated_at: string;
}

export interface GroupMember {
  id: string;
  group_id: string;
  user_id: string;
  joined_at: string;
}

export const groupsApi = {
  list: (page = 1, pageSize = 20) =>
    http.get<any, ApiResponse<PaginatedResponse<UserGroup>>>('/groups', { params: { page, page_size: pageSize } }),
  create: (data: { name: string; description?: string }) =>
    http.post<any, ApiResponse<UserGroup>>('/groups', data),
  update: (id: string, data: { name?: string; description?: string }) =>
    http.put<any, ApiResponse<string>>(`/groups/${id}`, data),
  delete: (id: string) =>
    http.delete<any, ApiResponse<string>>(`/groups/${id}`),
  listMembers: (groupId: string) =>
    http.get<any, ApiResponse<GroupMember[]>>(`/groups/${groupId}/members`),
  addMember: (groupId: string, userId: string) =>
    http.post<any, ApiResponse<string>>(`/groups/${groupId}/members`, { user_id: userId }),
  removeMember: (groupId: string, userId: string) =>
    http.delete<any, ApiResponse<string>>(`/groups/${groupId}/members/${userId}`),
};

// ===== Resources API =====
export interface Resource {
  id: string;
  tenant_id: string;
  resource_type: string;
  resource_key: string;
  display_name?: string;
  description?: string;
  created_at: string;
}

export const resourcesApi = {
  list: (page = 1, pageSize = 20) =>
    http.get<any, ApiResponse<PaginatedResponse<Resource>>>('/resources', { params: { page, page_size: pageSize } }),
  create: (data: { resource_type: string; resource_key: string; display_name?: string; description?: string }) =>
    http.post<any, ApiResponse<Resource>>('/resources', data),
  delete: (id: string) =>
    http.delete<any, ApiResponse<string>>(`/resources/${id}`),
  listGroupResources: (groupId: string) =>
    http.get<any, ApiResponse<Resource[]>>(`/groups/${groupId}/resources`),
  assignToGroup: (groupId: string, resourceId: string) =>
    http.post<any, ApiResponse<string>>(`/groups/${groupId}/resources`, { resource_id: resourceId }),
  removeFromGroup: (groupId: string, resourceId: string) =>
    http.delete<any, ApiResponse<string>>(`/groups/${groupId}/resources/${resourceId}`),
};

// ===== KV Store API =====
export interface KvEntry {
  namespace: string;
  key: string;
  value: any;
  updated_at: string;
}

export const kvApi = {
  get: (key: string, namespace = 'default') =>
    http.get<any, ApiResponse<KvEntry>>('/kv', { params: { key, namespace } }),
  set: (key: string, value: any, namespace = 'default') =>
    http.put<any, ApiResponse<KvEntry>>('/kv', { key, value, namespace }),
  delete: (key: string, namespace = 'default') =>
    http.delete<any, ApiResponse<string>>('/kv', { params: { key, namespace } }),
  list: (params?: { namespace?: string; prefix?: string; page?: number; page_size?: number }) =>
    http.get<any, ApiResponse<PaginatedResponse<KvEntry>>>('/kv/list', { params }),
};

// ===== Tenants API =====
export interface Tenant {
  id: string;
  name: string;
  display_name?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export const tenantsApi = {
  list: (page = 1, pageSize = 20) =>
    http.get<any, ApiResponse<PaginatedResponse<Tenant>>>('/tenants', { params: { page, page_size: pageSize } }),
  getCurrent: () =>
    http.get<any, ApiResponse<Tenant>>('/tenants/current'),
};

// ===== Mods API =====
export interface ModInfo {
  name: string;
  version?: string;
  description?: string;
  loaded: boolean;
  enabled_in_config: boolean;
  loading_mode: string;
  ws_router_active: boolean;
  api_prefix?: string;
  require_auth: boolean;
  library_path?: string;
  services: string[];
}

export const modsApi = {
  list: () => http.get<any, ApiResponse<ModInfo[]>>('/mods'),
  load: (name: string) => http.post<any, ApiResponse<null>>(`/mods/${name}/load`),
  unload: (name: string) => http.post<any, ApiResponse<null>>(`/mods/${name}/unload`),
  reload: (name: string) => http.post<any, ApiResponse<null>>(`/mods/${name}/reload`),
  updateConfig: (name: string, enabled: boolean) =>
    http.put<any, ApiResponse<null>>(`/mods/${name}/config`, { enabled }),
};
