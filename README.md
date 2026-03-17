Table Tennis Round-Robin Manager

A lightweight web app for running fair, organized table tennis tournaments on a single table. Designed for casual group play with 3 to 8 players.

How it works

Set up your players once, and the app automatically generates a complete round-robin schedule — every player faces every other player exactly once per round. The match order is optimized so no player sits out for longer than necessary. When the last match is done, the round loops seamlessly into the next one, building an ongoing competition with no manual restarts needed.

Features

Player setup — 3 to 8 players, with customizable names. Tap the gear icon anytime to adjust.
Optimized scheduling — uses a circle-method algorithm with greedy reordering to minimize idle wait time on a single table.
Match tracking — record a winner or skip a match. The active match is always highlighted at the top of the list.
Infinite rounds — after all matches complete, a round summary shows the top 3 players, then a single tap starts the next round with a freshly ordered schedule.
Cumulative standings — the rankings tab accumulates wins and losses across all rounds, giving a true all-time leaderboard. Win rate is calculated automatically.
Reset standings — the rankings tab has a dedicated button to wipe the cumulative stats without interrupting the current round.
Persistent state — everything is saved locally in the browser, so a page refresh or accidental close picks up exactly where you left off.

Thoughts:
```
如果是 只有 1 张球台，而且要求：

5个人打到的场数一样
等待时间尽量小
那本质上就是要安排一个 5人单循环，共 10 场，每人 4 场，并把出场顺序排得尽量均匀。
一个很好的排法是：
场次 对阵
1 A vs B
2 C vs D
3 A vs E
4 B vs C
5 D vs E
6 A vs C
7 B vs E
8 A vs D
9 C vs E
10 B vs D
这样每个人都正好打 4 场。
各自出场位置是：
• A: 1, 3, 6, 8
• B: 1, 4, 7, 10
• C: 2, 4, 6, 9
• D: 2, 5, 8, 10
• E: 3, 5, 7, 9
可以看出，大家的出场都比较均匀，基本不会连续等特别久。
这里最大的空档大约是中间隔 2 到 3 场，这已经很接近最优了，因为：
• 总共 10 场
• 每人只打 4 场
• 不可能让每个人都总是隔 1 场就上一次
所以这类“均匀穿插”的赛程，就是等待时间最小化的思路。
```
