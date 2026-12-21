/*
 * data/puzzles.js — M3-0 五道谜题与短剧情数据
 *
 * 纯数据：不包含答题校验、DOM、计时或任何游戏逻辑。
 * 作为经典脚本加载后暴露 window.PUZZLE_DATA；在 Node 环境也可 require 用于校验。
 *
 * 数据契约：
 *   meta.chestOrder[]          与 data/campus.js 的 chests 顺序一致。
 *   story.opening.pages[]      开场剧情卡（3 页，可翻页）。
 *   story.stages[]             5 个宝箱的阶段剧情；chestId / puzzleId 一一对应。
 *   story.ending               集齐 5 角星图（fragmentIds）后的终局文案。
 *   puzzles[]                  恰好 5 题；每题均含：
 *     id, order, chestId, locationId, locationName, npcId, locationClue
 *     type, typeLabel, title, difficulty, difficultyLabel, estimatedMinutes
 *     prompt, answerFormat, answer, acceptedAnswers
 *     hints[{ level, label, text }]   恰好 2 级，从轻提示到强提示。
 *     feedback{ wrong, correct }      答错可重试；答对为解锁文案。
 *     storyStageId                    指向 story.stages[].id（答对剧情）。
 *     options[]                       仅逻辑选择题提供。
 *
 * acceptedAnswers 以标准答案为首项，并列出等价写法（大小写、全半角、
 * 常见分隔/空格、同义名称或中文数字读法）。匹配前按 meta.answerRules 归一化；
 * 本文件只声明规则，不实现归一化或判题。
 *
 * 宝箱/地点/NPC 对应关系以 main 的 data/campus.js 为准：
 *   chest-1 图书馆（npc-librarian）、chest-2 教学大楼（npc-student）、
 *   chest-3 体育馆（npc-coach）、chest-4 荔园学生宿舍（npc-guide）、
 *   chest-5 岁月湖餐厅（npc-caretaker）。
 */
(function (root, data) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = data;
  root.PUZZLE_DATA = data;
})(typeof globalThis !== 'undefined' ? globalThis : this, {
  "meta": {
    "id": "m3-0-puzzles-and-story",
    "stage": "M3-0",
    "title": "校园寻宝：星图谜踪 · 谜题与短剧情数据",
    "version": "1.0.0",
    "puzzleCount": 5,
    "estimatedMinutes": 12,
    "chestOrder": [
      "chest-1",
      "chest-2",
      "chest-3",
      "chest-4",
      "chest-5"
    ],
    "answerRules": {
      "trim": true,
      "collapseWhitespace": true,
      "ignoreCase": true,
      "fullWidthToHalfWidth": true
    }
  },
  "story": {
    "opening": {
      "id": "opening",
      "title": "星图社的邀请",
      "pages": [
        {
          "id": "opening-1",
          "title": "五只宝箱",
          "text": "星图社在校园里留下五只宝箱，每只宝箱里都封存着一角星图。没有人见过完整的星图，只知道集齐五角碎片，它才会重新发光。"
        },
        {
          "id": "opening-2",
          "title": "五位引路人",
          "text": "五只宝箱分别藏在图书馆、教学大楼、体育馆、荔园学生宿舍和岁月湖餐厅附近，五位校园引路人各守着一只宝箱的线索。和他们多聊两次，方向就会清楚起来。"
        },
        {
          "id": "opening-3",
          "title": "出发吧",
          "text": "带上好奇心出发吧。每解开一道谜题，你就会得到一角星图碎片；五角归位，星图社留下的最后一页便会揭开。"
        }
      ]
    },
    "stages": [
      {
        "id": "stage-1",
        "order": 1,
        "chestId": "chest-1",
        "puzzleId": "puzzle-1",
        "fragmentId": "fragment-1",
        "fragmentName": "启卷",
        "title": "第一角星图 · 启卷",
        "text": "箱盖轻启，一角星图落在掌心。墨蓝的底上，几颗小星排成一册翻开的书——图书馆的灯光，原来也能被画成星座。"
      },
      {
        "id": "stage-2",
        "order": 2,
        "chestId": "chest-2",
        "puzzleId": "puzzle-2",
        "fragmentId": "fragment-2",
        "fragmentName": "问道",
        "title": "第二角星图 · 问道",
        "text": "第二角星图缓缓展开，细线从教学大楼的屋脊一路连向远处。你把它叠在第一角旁边，星图又亮了一分。"
      },
      {
        "id": "stage-3",
        "order": 3,
        "chestId": "chest-3",
        "puzzleId": "puzzle-3",
        "fragmentId": "fragment-3",
        "fragmentName": "跃动",
        "title": "第三角星图 · 跃动",
        "text": "这一角星图闪着跳跃的光，星点像在跑道上接力。把它拼上去，原本安静的星座忽然有了向前的动势。"
      },
      {
        "id": "stage-4",
        "order": 4,
        "chestId": "chest-4",
        "puzzleId": "puzzle-4",
        "fragmentId": "fragment-4",
        "fragmentName": "守望",
        "title": "第四角星图 · 守望",
        "text": "第四角星图上，一颗温和的星守在宿舍窗边。四角星图在手，你已能看见一条若隐若现的星轨。"
      },
      {
        "id": "stage-5",
        "order": 5,
        "chestId": "chest-5",
        "puzzleId": "puzzle-5",
        "fragmentId": "fragment-5",
        "fragmentName": "烟火",
        "title": "第五角星图 · 烟火",
        "text": "最后一角星图带着饭菜的热气落进掌心。五角齐全，碎片彼此牵引，一幅完整的星图正缓缓成形。"
      }
    ],
    "ending": {
      "id": "ending",
      "title": "星图重聚",
      "text": "五角星图合而为一，星光沿着图书馆、教学大楼、体育馆、荔园学生宿舍和岁月湖餐厅连成一幅完整的校园星图。星图社的留言在星光中浮现：“宝藏从来不在终点——是你走过的路，让你看见了身边的星光。”",
      "fragmentIds": [
        "fragment-1",
        "fragment-2",
        "fragment-3",
        "fragment-4",
        "fragment-5"
      ]
    }
  },
  "puzzles": [
    {
      "id": "puzzle-1",
      "order": 1,
      "chestId": "chest-1",
      "locationId": "location-library",
      "locationName": "图书馆",
      "npcId": "npc-librarian",
      "locationClue": "图书馆前广场西南角外的林荫路边（从广场西南边沿林荫路往南一小段）。",
      "type": "word-riddle",
      "typeLabel": "文字谜语",
      "title": "字里的光",
      "difficulty": 1,
      "difficultyLabel": "入门",
      "estimatedMinutes": 1,
      "prompt": "图书馆的书架上贴着一张星图社的字谜卡：\n\n日与月，手拉手；\n一个在左，一个在右。\n夜里读书需要它，\n一字照亮小窗口。\n\n（打一字）",
      "answerFormat": "输入一个汉字",
      "answer": "明",
      "acceptedAnswers": [
        "明",
        "ming",
        "明亮"
      ],
      "hints": [
        {
          "level": 1,
          "label": "拆字",
          "text": "谜底是一个字。先别猜夜空，试把前两句当成拆字提示：日和月，一个在左，一个在右。"
        },
        {
          "level": 2,
          "label": "词义",
          "text": "‘日’在左、‘月’在右，两个部件合起来，就是那个和‘亮’常连在一起、也表示清楚懂得的字。"
        }
      ],
      "feedback": {
        "wrong": "谜底还不对。先看前两句：‘日’在左、‘月’在右，把它们合起来再看。",
        "correct": "谜底正是‘明’！书页间的星纹亮了起来，宝箱的锁轻轻弹开。"
      },
      "storyStageId": "stage-1"
    },
    {
      "id": "puzzle-2",
      "order": 2,
      "chestId": "chest-2",
      "locationId": "location-teaching-main",
      "locationName": "教学大楼",
      "npcId": "npc-student",
      "locationClue": "校医院东南角外、逸仙大道路边，教学大楼西北段外侧。",
      "type": "numeric-code",
      "typeLabel": "数字密码",
      "title": "星轨密码",
      "difficulty": 2,
      "difficultyLabel": "基础",
      "estimatedMinutes": 2,
      "prompt": "教学大楼的公告栏上，星图社贴着一张密码题：\n\n一个四位数，四个数字互不相同，而且都不是 0。\n① 千位比百位大 2；\n② 百位是十位的 2 倍；\n③ 个位比千位小 1；\n④ 四个数字之和是 17。\n\n这个四位数是多少？",
      "answerFormat": "输入四位数字",
      "answer": "6425",
      "acceptedAnswers": [
        "6425",
        "６４２５",
        "6 4 2 5",
        "6-4-2-5",
        "六四二五"
      ],
      "hints": [
        {
          "level": 1,
          "label": "设未知数",
          "text": "四个数位互不相同且不为 0。试着用百位表示其余三位：千位=百位+2，十位=百位÷2，个位=百位+1。"
        },
        {
          "level": 2,
          "label": "逐一验证",
          "text": "十位必须是整数，所以百位只能是 2、4、6、8 中的一个；千位、个位也都要是一位数。逐个代入‘四个数字之和是 17’，只有一个偶数符合。"
        }
      ],
      "feedback": {
        "wrong": "密码锁没有反应。四个条件必须同时成立，先用同一个符号表示四个数位，再把它们加起来看看。",
        "correct": "咔哒！6425 与锁盘对齐，箱盖弹开，第二角星图就在箱中。"
      },
      "storyStageId": "stage-2"
    },
    {
      "id": "puzzle-3",
      "order": 3,
      "chestId": "chest-3",
      "locationId": "location-gymnasium",
      "locationName": "体育馆",
      "npcId": "npc-coach",
      "locationClue": "体育馆南墙外、林荫路北侧路边。",
      "type": "map-coordinate",
      "typeLabel": "地图坐标",
      "title": "方格里的星位",
      "difficulty": 3,
      "difficultyLabel": "进阶",
      "estimatedMinutes": 2,
      "prompt": "星图社画了一张西区局部的 5×5 方格图（上北下南，列 A–E 从西到东，行 1–5 从北到南）：\n\n        A        B        C        D        E\n1 | 西田径场 | 足球场 | · | · | ·\n2 | · | · | · | · | ·\n3 | 游泳馆 | 体育馆 | 数学学院 | · | ·\n4 | · | · | · | · | ·\n5 | · | · | · | · | ·\n\n已知：A1=西田径场，B1=足球场，A3=游泳馆，B3=体育馆，C3=数学学院，其余格子为空。\n\n线索卡：“从西田径场出发，向南走 2 格，再向东走 1 格，最后向南走 1 格。”\n终点就是宝箱所在的格子。请写出它的坐标（列字母+行号，如 A1）。",
      "answerFormat": "输入列字母+行号，例如 A1",
      "answer": "B4",
      "acceptedAnswers": [
        "B4",
        "b4",
        "Ｂ４",
        "B 4",
        "B-4",
        "第B列第4行",
        "B列4行"
      ],
      "hints": [
        {
          "level": 1,
          "label": "认清方向",
          "text": "行号向下增大、列字母向右增大：向南 1 格就是行号加 1，向东 1 格就是字母往后移 1 位。"
        },
        {
          "level": 2,
          "label": "逐步走格",
          "text": "从 A1 出发：向南 2 格到 A3，向东 1 格到 B3；还要再向南 1 格，数到第 4 行。"
        }
      ],
      "feedback": {
        "wrong": "坐标不对。从 A1 出发，把‘向南’化成行号加 1、‘向东’化成字母后移，一步一步走，不要跳格。",
        "correct": "坐标 B4——体育馆正南方的那一格！格线泛起微光，第三角星图落入掌心。"
      },
      "storyStageId": "stage-3"
    },
    {
      "id": "puzzle-4",
      "order": 4,
      "chestId": "chest-4",
      "locationId": "location-liyuan-dorm",
      "locationName": "荔园学生宿舍",
      "npcId": "npc-guide",
      "locationClue": "荔园学生宿舍C栋东北角外、校医院西侧、荔园路尽头附近。",
      "type": "logic-choice",
      "typeLabel": "逻辑选择",
      "title": "四楼住着谁",
      "difficulty": 4,
      "difficultyLabel": "挑战",
      "estimatedMinutes": 3,
      "prompt": "荔园学生宿舍里住着星图社的五位成员：小满、阿澈、书宁、星遥、林溪。五人各住一层，正好住满 1–5 楼。已知：\n① 星遥住在 3 楼；\n② 书宁与林溪是相邻楼层，且书宁的楼层比林溪高；\n③ 小满的楼层比阿澈高；\n④ 小满的楼层比林溪高。\n\n谁住在 4 楼？\nA. 小满　B. 阿澈　C. 书宁　D. 星遥　E. 林溪",
      "answerFormat": "输入选项字母或姓名，例如 B 或 阿澈",
      "answer": "B",
      "acceptedAnswers": [
        "B",
        "b",
        "Ｂ",
        "阿澈",
        "选项B",
        "选项 B",
        "选B",
        "选 B"
      ],
      "options": [
        {
          "key": "A",
          "text": "小满"
        },
        {
          "key": "B",
          "text": "阿澈"
        },
        {
          "key": "C",
          "text": "书宁"
        },
        {
          "key": "D",
          "text": "星遥"
        },
        {
          "key": "E",
          "text": "林溪"
        }
      ],
      "hints": [
        {
          "level": 1,
          "label": "列出可能",
          "text": "星遥占了 3 楼。书宁与林溪相邻且书宁更高，可能的楼层对只有‘2 楼与 1 楼’或‘5 楼与 4 楼’。"
        },
        {
          "level": 2,
          "label": "排除一种",
          "text": "如果书宁住 5 楼、林溪住 4 楼，小满必须比 4 楼还高，可 5 楼已经有人了。所以书宁住 2 楼、林溪住 1 楼；剩下 4、5 楼留给小满和阿澈，且小满更高。"
        }
      ],
      "feedback": {
        "wrong": "还没选对。先用星遥锁定 3 楼，再看书宁与林溪这对相邻楼层能放在哪里；注意小满还要比林溪高。",
        "correct": "选对了，4 楼住的是阿澈（B）！门牌上的星芒一闪，第四只宝箱打开了。"
      },
      "storyStageId": "stage-4"
    },
    {
      "id": "puzzle-5",
      "order": 5,
      "chestId": "chest-5",
      "locationId": "location-suijue-restaurant",
      "locationName": "岁月湖餐厅",
      "npcId": "npc-caretaker",
      "locationClue": "岁月湖餐厅南墙外、林荫路边（绕到餐厅南侧）。",
      "type": "sequence-order",
      "typeLabel": "顺序排列",
      "title": "最后一条星轨",
      "difficulty": 5,
      "difficultyLabel": "压轴",
      "estimatedMinutes": 4,
      "prompt": "岁月湖餐厅的餐桌上，星图社留下了最后一道题和五张星轨卡。五张卡编号为 1、2、3、4、5，要排成一列：\n\n① 1 号卡后面紧挨着 3 号卡；\n② 2 号卡后面紧挨着 5 号卡；\n③ 4 号卡在 1 号卡的左边；\n④ 3 号卡不在最右端。\n\n请按从左到右的顺序写出五张卡的编号。",
      "answerFormat": "输入五位数字，从左到右",
      "answer": "41325",
      "acceptedAnswers": [
        "41325",
        "４１３２５",
        "4 1 3 2 5",
        "4-1-3-2-5",
        "4,1,3,2,5",
        "四一三二五"
      ],
      "hints": [
        {
          "level": 1,
          "label": "捆绑相邻",
          "text": "把相邻的两对各看成一个整体：‘13’（1 后面紧跟 3）和‘25’（2 后面紧跟 5）。"
        },
        {
          "level": 2,
          "label": "排除位置",
          "text": "‘4 在 1 的左边’说明‘13’不能从第 1 位开始；‘3 不在最右端’又排除了它从第 4 位开始。若‘13’从第 3 位开始，‘25’只能占前两位，4 就被挤到 1 的右边了。所以‘13’从第 2 位开始，剩下的位置就能排出来。"
        }
      ],
      "feedback": {
        "wrong": "星轨卡还没排对。先把相邻的两对‘13’和‘25’各绑成一个整体，再用‘4 在 1 的左边’和‘3 不在最右端’检查剩下的空位。",
        "correct": "41325——五张星轨卡依次亮起，最后一只宝箱打开，第五角星图缓缓升起。"
      },
      "storyStageId": "stage-5"
    }
  ]
});
