
export interface UserInfoLike {
  isValid(): boolean;
  isAbleToUsePlugin(): boolean;
  getLicenseName(): string;
}

export interface UserInfoConstructor {
  new(data: Record<string, unknown>): UserInfoLike;
}
