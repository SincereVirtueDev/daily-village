import { createServer, getServerPort, context, redis, reddit } from '@devvit/web/server';
import { createHandler } from './handler.mjs';

const handler = createHandler({
  redis,
  getUser: () => context.userId,
  getSubreddit: () => context.subredditName,
  isModerator: async () => {
    if(!context.userId||!context.subredditName)return false;
    const user=await reddit.getUserById(context.userId);
    if(!user)return false;
    const moderators=await reddit.getModerators({subredditName:context.subredditName,username:user.username,limit:1}).all();
    return moderators.some(moderator=>moderator.id===context.userId);
  },
  createPost: (subredditName: string) => reddit.submitCustomPost({
    subredditName,
    entry: 'default',
    title: 'Daily Village — build today’s village!',
    textFallback: { text: 'Play the Daily Village puzzle in a Reddit client that supports interactive posts.' },
  }),
});
createServer(handler).listen(getServerPort());
