export interface PostLike {
	id: string;
	data: {
		pubDate: Date;
		category: string;
		tags?: string[];
	};
}

export interface RssPostLike {
	id: string;
	data: {
		title: string;
		description: string;
		pubDate: Date;
		category: string;
		tags?: string[];
	};
}

export interface RssItem {
	title: string;
	description: string;
	pubDate: Date;
	link: string;
	categories: string[];
}

export function toRssItem(post: RssPostLike): RssItem;

export type PostMonthLike<T extends PostLike = PostLike> = {
	year: number;
	month: number;
	posts: T[];
};

export function newestFirst<T extends PostLike>(a: T, b: T): number;
export function readingTime(body?: string): string;
export function getPrevNext<T extends PostLike>(
	id: string,
	posts?: T[],
): Promise<{ prev: T | null; next: T | null }>;
export function groupByMonth<T extends PostLike>(posts: T[]): PostMonthLike<T>[];
export function getRelated<T extends PostLike>(
	post: T,
	n?: number,
	posts?: T[],
): Promise<T[]>;

export const SITE_TIME_ZONE: string;
export function dateParts(date: Date): { year: number; month: number; day: number };
export function formatMonthDay(date: Date): string;
export function formatDotDate(date: Date): string;
export function formatKoreanDate(date: Date, options?: { withYear?: boolean }): string;
