export type UserRole = "admin" | "user";

export interface UserPublic {
  id: string;
  username: string;
  role: UserRole;
  region: string;
  createdAt: string;
}

export interface UserWithToken extends UserPublic {
  token: string;
}

export interface Zone {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  createdAt: string;
  restaurantCount?: number;
}

export interface PublicUserBadge {
  userId: string;
  username: string;
  region: string;
  createdAt: string;
}

export interface RestaurantComment {
  id: string;
  restaurantId: string;
  userId: string;
  username: string;
  userRegion: string;
  content: string;
  createdAt: string;
}

export interface Restaurant {
  id: string;
  zoneId: string;
  zoneName: string;
  name: string;
  tags: string[];
  note: string;
  headRevisionId: string | null;
  createdAt: string;
  updatedAt: string;
  favorites: PublicUserBadge[];
  blacklists: PublicUserBadge[];
  recentCheckins: PublicUserBadge[];
  commentCount: number;
  revisionCount: number;
}

export interface RestaurantDetail extends Restaurant {
  comments: RestaurantComment[];
}

export interface RestaurantRevision {
  id: string;
  restaurantId: string;
  parentId: string | null;
  revertedFromId: string | null;
  zoneId: string;
  zoneName: string;
  name: string;
  tags: string[];
  note: string;
  message: string;
  authorId: string | null;
  authorUsername: string;
  createdAt: string;
  isHead: boolean;
}

export interface RoomMemberState {
  userId: string;
  username: string;
  region: string;
  isHost: boolean;
  ready: boolean;
  personalBlacklistIds: string[];
  excludedZoneIds: string[];
  excludedRestaurantIds: string[];
  excludedTags: string[];
  joinedAt: string;
}

export interface RoomDetail {
  code: string;
  hostUserId: string;
  hostUsername: string;
  status: "open" | "drawn" | "closed";
  drawCount: number;
  resultRestaurant: Restaurant | null;
  resultReason: string | null;
  members: RoomMemberState[];
  mergedExcludedZoneIds: string[];
  mergedExcludedRestaurantIds: string[];
  mergedExcludedTags: string[];
  remainingCount: number;
  totalCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface RoomSummary {
  code: string;
  hostUsername: string;
  status: "open" | "drawn" | "closed";
  memberCount: number;
  resultRestaurantName: string | null;
  updatedAt: string;
}
