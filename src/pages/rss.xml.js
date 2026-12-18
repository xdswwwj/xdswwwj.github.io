import { getSortedPosts } from '../lib/posts';
import { toRssItem } from '../lib/posts-pure.mjs';
import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';

export async function GET(context) {
	const posts = await getSortedPosts();
	return rss({
		title: SITE_TITLE,
		description: SITE_DESCRIPTION,
		site: context.site,
		items: posts.map(toRssItem),
	});
}
