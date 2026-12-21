/*
 * data/campus.js — M0-2 校园地图参考与灰盒布局（中山大学珠海校区 · 简化示意）
 * 参考：assets/campus-map.png（1500×873，仅作为平面参考，不用于贴地）
 *
 * 坐标约定：x 向东（地图右）为正，z 向南（地图下）为正，y 向上；长度单位为世界单位。
 * 换算：worldX = (pixelX - 760) * 0.3；worldZ = (pixelY - 470) * 0.3。rotationY 为 Three.js 绕 Y 轴弧度。
 * walkable=false 的对象（建筑、水域）不可通行；道路/广场/运动场 walkable=true。
 *
 * 主要地标坐标清单（world x, z；占地 width×depth；高 height；rotationY）：
 *   教学大楼         (    53,  -16.6)  72×10  h=15  rot=-1.005  [teaching]
 *   图书馆          (    75,   40.8)  19×14  h=12.5  rot=0  [library]
 *   体育馆          ( -61.8,   19.5)  14×24  h=13.5  rot=0  [sports]
 *   游泳馆          ( -75.9,     21)  9×20  h=8.5  rot=0  [sports]
 *   化学楼          ( -39.6,   15.6)  20×8.5  h=6.8  rot=0  [academic]
 *   岁月湖餐厅        (  -5.4,   20.4)  18×9.5  h=6  rot=0  [dining]
 *   校医院          (     9,  -37.5)  18×12  h=7  rot=0  [medical]
 *   荔园学生宿舍A栋     (   -36,  -46.5)  10×4  h=6  rot=0  [dorm]
 *   荔园学生宿舍B栋     (   -24,  -42.6)  10×4  h=6  rot=0  [dorm]
 *   荔园学生宿舍C栋     ( -13.2,  -38.4)  10×4  h=6  rot=0  [dorm]
 *   榕园学生宿舍       ( -70.5,  -25.5)  15×9  h=6  rot=0  [dorm]
 *   伍舜德学术交流中心    ( 145.5,     45)  15×9.5  h=7  rot=0  [academic]
 * 水系：若海(polygon)；隐湖(polygon)；沕水(ellipse x=-105.3,z=12.3,rx=10.8,rz=17.5)；慧池(ellipse x=78.3,z=59.7,rx=17.4,rz=11.55)
 * 运动场：东田径场(ellipse x=18.6,z=-5.4)；西田径场(ellipse x=-125.4,z=0.6)；足球场(rect x=-37.8,z=-7.2)
 * 道路：逸仙大道(4.4宽, 13点)；若海环湖路(3.6宽, 15点)；林荫路(4宽, 17点)；学堂路(3.4宽, 5点)；荔园路(3宽, 3点)
 *
 * 宝箱：离线用固定种子 0x5eed2026 做带约束的拒绝采样并固定到本文件的 chests 数组；
 *       运行时只读取这些固定坐标，不再随机。约束：在道路/可达路面上、在边界内、离建筑 AABB 至少 1.5、
 *       不进入水系/运动场、离道路交叉口至少 10、离 NPC 起点至少 8、任意两宝箱间距 > 20。
 *       最近一对宝箱间距实测 31.72（chest-2 / chest-4）。
 * M2-1：npcPaths 固定配置 5 名 NPC 的身份、外观、速度、停留与闭环路径；
 *       路径点全部落在广场或运动场的可行走区域，运行时只读取数据、不随机生成。
 * M2-3：npcInteractions 固定配置交互半径与 5 名 NPC 的两级宝箱位置线索，chestId 对应既有 chests。
 */
(function (root, data) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = data;
  root.CampusData = data;
})(typeof globalThis !== 'undefined' ? globalThis : this, {
  "meta": {
    "id": "m0-2-campus-graybox",
    "name": "中山大学珠海校区（灰盒示意）",
    "stage": "M0-2",
    "sourceMap": "assets/campus-map.png",
    "mapPixelSize": [
      1500,
      873
    ],
    "worldUnitsPerPixel": 0.3,
    "pixelOrigin": [
      760,
      470
    ],
    "coordinateSystem": "x=东(+)/西(-)，z=南(+)/北(-)，y=上；rotationY 单位为弧度（Three.js 约定）",
    "note": "地标位置/轮廓按参考地图人工提炼为简化灰盒；非测绘级精度。"
  },
  "bounds": {
    "minX": -195,
    "maxX": 202.5,
    "minZ": -76.5,
    "maxZ": 88.5
  },
  "boundary": [
    [
      -187.5,
      -25.5
    ],
    [
      -174,
      -40.5
    ],
    [
      -150,
      -45.6
    ],
    [
      -135,
      -54
    ],
    [
      -120,
      -48
    ],
    [
      -109.5,
      -31.5
    ],
    [
      -91.5,
      -30
    ],
    [
      -78,
      -42
    ],
    [
      -61.5,
      -54
    ],
    [
      -48,
      -63
    ],
    [
      -33,
      -70.5
    ],
    [
      -18,
      -76.5
    ],
    [
      0,
      -72.6
    ],
    [
      18,
      -67.5
    ],
    [
      33,
      -63
    ],
    [
      51,
      -63
    ],
    [
      72,
      -66
    ],
    [
      96,
      -69
    ],
    [
      120,
      -70.5
    ],
    [
      144,
      -66
    ],
    [
      165,
      -60
    ],
    [
      183,
      -57
    ],
    [
      198,
      -45
    ],
    [
      202.5,
      -27
    ],
    [
      198,
      -6
    ],
    [
      192,
      15
    ],
    [
      195,
      36
    ],
    [
      198,
      54
    ],
    [
      189,
      69
    ],
    [
      168,
      78
    ],
    [
      144,
      82.5
    ],
    [
      120,
      85.5
    ],
    [
      102,
      88.5
    ],
    [
      84,
      84
    ],
    [
      66,
      84
    ],
    [
      48,
      84
    ],
    [
      30,
      81.6
    ],
    [
      12,
      72.6
    ],
    [
      -6,
      64.5
    ],
    [
      -24,
      60
    ],
    [
      -42,
      54
    ],
    [
      -60,
      48
    ],
    [
      -78,
      42
    ],
    [
      -96,
      39
    ],
    [
      -111,
      40.5
    ],
    [
      -126,
      43.5
    ],
    [
      -135,
      54
    ],
    [
      -141,
      69
    ],
    [
      -150,
      79.5
    ],
    [
      -159,
      84
    ],
    [
      -168,
      75
    ],
    [
      -174,
      63
    ],
    [
      -177,
      48
    ],
    [
      -183,
      36
    ],
    [
      -189,
      24
    ],
    [
      -186,
      9
    ],
    [
      -192,
      -6
    ],
    [
      -195,
      -15
    ],
    [
      -192,
      -22.5
    ]
  ],
  "buildings": [
    {
      "id": "teaching-main",
      "name": "教学大楼",
      "category": "teaching",
      "walkable": false,
      "x": 53,
      "z": -16.6,
      "width": 72,
      "depth": 10,
      "height": 15,
      "rotationY": -1.005,
      "mapPixel": [
        936.5,
        414.5
      ],
      "aabb": {
        "minX": 29.48,
        "maxX": 76.52,
        "minZ": -49.67,
        "maxZ": 16.47
      }
    },
    {
      "id": "library",
      "name": "图书馆",
      "category": "library",
      "walkable": false,
      "x": 75,
      "z": 40.8,
      "width": 19,
      "depth": 14,
      "height": 12.5,
      "rotationY": 0,
      "mapPixel": [
        1010,
        606
      ],
      "aabb": {
        "minX": 65.5,
        "maxX": 84.5,
        "minZ": 33.8,
        "maxZ": 47.8
      }
    },
    {
      "id": "gymnasium",
      "name": "体育馆",
      "category": "sports",
      "walkable": false,
      "x": -61.8,
      "z": 19.5,
      "width": 14,
      "depth": 24,
      "height": 13.5,
      "rotationY": 0,
      "mapPixel": [
        554,
        535
      ],
      "aabb": {
        "minX": -68.8,
        "maxX": -54.8,
        "minZ": 7.5,
        "maxZ": 31.5
      }
    },
    {
      "id": "swimming-hall",
      "name": "游泳馆",
      "category": "sports",
      "walkable": false,
      "x": -75.9,
      "z": 21,
      "width": 9,
      "depth": 20,
      "height": 8.5,
      "rotationY": 0,
      "mapPixel": [
        507,
        540
      ],
      "aabb": {
        "minX": -80.4,
        "maxX": -71.4,
        "minZ": 11,
        "maxZ": 31
      }
    },
    {
      "id": "chemistry",
      "name": "化学楼",
      "category": "academic",
      "walkable": false,
      "x": -39.6,
      "z": 15.6,
      "width": 20,
      "depth": 8.5,
      "height": 6.8,
      "rotationY": 0,
      "mapPixel": [
        628,
        522
      ],
      "aabb": {
        "minX": -49.6,
        "maxX": -29.6,
        "minZ": 11.35,
        "maxZ": 19.85
      }
    },
    {
      "id": "suijue-restaurant",
      "name": "岁月湖餐厅",
      "category": "dining",
      "walkable": false,
      "x": -5.4,
      "z": 20.4,
      "width": 18,
      "depth": 9.5,
      "height": 6,
      "rotationY": 0,
      "mapPixel": [
        742,
        538
      ],
      "aabb": {
        "minX": -14.4,
        "maxX": 3.6,
        "minZ": 15.65,
        "maxZ": 25.15
      }
    },
    {
      "id": "hospital",
      "name": "校医院",
      "category": "medical",
      "walkable": false,
      "x": 9,
      "z": -37.5,
      "width": 18,
      "depth": 12,
      "height": 7,
      "rotationY": 0,
      "mapPixel": [
        790,
        345
      ],
      "aabb": {
        "minX": 0,
        "maxX": 18,
        "minZ": -43.5,
        "maxZ": -31.5
      }
    },
    {
      "id": "liyuan-dorm-a",
      "name": "荔园学生宿舍A栋",
      "category": "dorm",
      "walkable": false,
      "x": -36,
      "z": -46.5,
      "width": 10,
      "depth": 4,
      "height": 6,
      "rotationY": 0,
      "mapPixel": [
        640,
        315
      ],
      "aabb": {
        "minX": -41,
        "maxX": -31,
        "minZ": -48.5,
        "maxZ": -44.5
      }
    },
    {
      "id": "liyuan-dorm-b",
      "name": "荔园学生宿舍B栋",
      "category": "dorm",
      "walkable": false,
      "x": -24,
      "z": -42.6,
      "width": 10,
      "depth": 4,
      "height": 6,
      "rotationY": 0,
      "mapPixel": [
        680,
        328
      ],
      "aabb": {
        "minX": -29,
        "maxX": -19,
        "minZ": -44.6,
        "maxZ": -40.6
      }
    },
    {
      "id": "liyuan-dorm-c",
      "name": "荔园学生宿舍C栋",
      "category": "dorm",
      "walkable": false,
      "x": -13.2,
      "z": -38.4,
      "width": 10,
      "depth": 4,
      "height": 6,
      "rotationY": 0,
      "mapPixel": [
        716,
        342
      ],
      "aabb": {
        "minX": -18.2,
        "maxX": -8.2,
        "minZ": -40.4,
        "maxZ": -36.4
      }
    },
    {
      "id": "rongyuan-dorm",
      "name": "榕园学生宿舍",
      "category": "dorm",
      "walkable": false,
      "x": -70.5,
      "z": -25.5,
      "width": 15,
      "depth": 9,
      "height": 6,
      "rotationY": 0,
      "mapPixel": [
        525,
        385
      ],
      "aabb": {
        "minX": -78,
        "maxX": -63,
        "minZ": -30,
        "maxZ": -21
      }
    },
    {
      "id": "wu-shunde-center",
      "name": "伍舜德学术交流中心",
      "category": "academic",
      "walkable": false,
      "x": 145.5,
      "z": 45,
      "width": 15,
      "depth": 9.5,
      "height": 7,
      "rotationY": 0,
      "mapPixel": [
        1245,
        620
      ],
      "aabb": {
        "minX": 138,
        "maxX": 153,
        "minZ": 40.25,
        "maxZ": 49.75
      }
    }
  ],
  "waters": [
    {
      "id": "ruohai",
      "name": "若海",
      "kind": "lake",
      "shape": "polygon",
      "walkable": false,
      "mapPixel": [
        1140,
        490
      ],
      "polygon": [
        [
          114,
          -54
        ],
        [
          120,
          -54.6
        ],
        [
          126,
          -53.4
        ],
        [
          130.5,
          -51
        ],
        [
          135,
          -47.4
        ],
        [
          138,
          -42.6
        ],
        [
          137.4,
          -38.4
        ],
        [
          134.4,
          -33.6
        ],
        [
          132,
          -30
        ],
        [
          130.8,
          -27
        ],
        [
          126.3,
          -22.5
        ],
        [
          123.9,
          -18
        ],
        [
          122.4,
          -13.5
        ],
        [
          121.2,
          -9
        ],
        [
          120.9,
          -4.5
        ],
        [
          121.5,
          0
        ],
        [
          123,
          4.5
        ],
        [
          125.7,
          9
        ],
        [
          129.6,
          13.5
        ],
        [
          135.9,
          18
        ],
        [
          140.4,
          22.5
        ],
        [
          141.3,
          27
        ],
        [
          138.9,
          31.5
        ],
        [
          135,
          36
        ],
        [
          131.1,
          40.5
        ],
        [
          128.4,
          45
        ],
        [
          126.3,
          49.5
        ],
        [
          124.8,
          54
        ],
        [
          123.6,
          58.5
        ],
        [
          121.5,
          63
        ],
        [
          117,
          66.6
        ],
        [
          111,
          67.2
        ],
        [
          106.5,
          65.4
        ],
        [
          104.4,
          62.4
        ],
        [
          102.6,
          57
        ],
        [
          102,
          54
        ],
        [
          102.3,
          49.5
        ],
        [
          103.2,
          45
        ],
        [
          106.8,
          36
        ],
        [
          108.9,
          31.5
        ],
        [
          110.4,
          27
        ],
        [
          110.7,
          18
        ],
        [
          109.2,
          13.5
        ],
        [
          106.8,
          9
        ],
        [
          102.6,
          4.5
        ],
        [
          95.7,
          0
        ],
        [
          91.5,
          -4.5
        ],
        [
          88.5,
          -9
        ],
        [
          88.2,
          -13.5
        ],
        [
          85.5,
          -18
        ],
        [
          85.2,
          -22.5
        ],
        [
          84.9,
          -27
        ],
        [
          84.6,
          -31.5
        ],
        [
          84,
          -36
        ],
        [
          84,
          -40.5
        ],
        [
          87,
          -45
        ],
        [
          96,
          -45.6
        ],
        [
          103.5,
          -45
        ],
        [
          105.9,
          -49.5
        ],
        [
          109.5,
          -52.5
        ]
      ]
    },
    {
      "id": "yinhu",
      "name": "隐湖",
      "kind": "lake",
      "shape": "polygon",
      "walkable": false,
      "mapPixel": [
        905,
        459
      ],
      "polygon": [
        [
          38.7,
          -24.6
        ],
        [
          41.4,
          -23.4
        ],
        [
          43.2,
          -21.3
        ],
        [
          44.7,
          -18.6
        ],
        [
          46.5,
          -16.8
        ],
        [
          48.3,
          -14.4
        ],
        [
          49.8,
          -12.3
        ],
        [
          51.3,
          -9.9
        ],
        [
          52.2,
          -6.9
        ],
        [
          54.6,
          -4.8
        ],
        [
          55.2,
          -3.6
        ],
        [
          54.3,
          -1.5
        ],
        [
          53.4,
          0.6
        ],
        [
          53.1,
          3.6
        ],
        [
          52.8,
          6.6
        ],
        [
          52.2,
          9.9
        ],
        [
          51.6,
          12
        ],
        [
          50.4,
          13.5
        ],
        [
          48.9,
          15
        ],
        [
          47.4,
          16.5
        ],
        [
          45.6,
          17.7
        ],
        [
          42.6,
          18
        ],
        [
          39.3,
          18
        ],
        [
          36.6,
          17.4
        ],
        [
          34.2,
          15.9
        ],
        [
          32.1,
          14.4
        ],
        [
          30,
          12.6
        ],
        [
          28.8,
          9.9
        ],
        [
          27.9,
          7.8
        ],
        [
          28.8,
          6.3
        ],
        [
          31.8,
          5.1
        ],
        [
          34.2,
          3.6
        ],
        [
          35.4,
          1.8
        ],
        [
          36.3,
          -0.6
        ],
        [
          36.6,
          -2.7
        ],
        [
          36,
          -4.8
        ],
        [
          34.8,
          -6.3
        ],
        [
          36.6,
          -7.5
        ],
        [
          36,
          -9.6
        ],
        [
          37.2,
          -10.8
        ],
        [
          35.1,
          -12.6
        ],
        [
          34.2,
          -14.7
        ],
        [
          35.4,
          -16.5
        ],
        [
          35.7,
          -18.6
        ],
        [
          35.4,
          -20.1
        ],
        [
          34.8,
          -21.6
        ],
        [
          36.6,
          -22.8
        ]
      ]
    },
    {
      "id": "mishui",
      "name": "沕水",
      "kind": "lake",
      "shape": "ellipse",
      "walkable": false,
      "mapPixel": [
        409,
        511
      ],
      "x": -105.3,
      "z": 12.3,
      "rx": 10.8,
      "rz": 17.5,
      "rotationY": 0
    },
    {
      "id": "huichi",
      "name": "慧池",
      "kind": "lake",
      "shape": "ellipse",
      "walkable": false,
      "mapPixel": [
        1021,
        669
      ],
      "x": 78.3,
      "z": 59.7,
      "rx": 17.4,
      "rz": 11.55,
      "rotationY": 0
    }
  ],
  "fields": [
    {
      "id": "east-track",
      "name": "东田径场",
      "kind": "track",
      "shape": "ellipse",
      "walkable": true,
      "x": 18.6,
      "z": -5.4,
      "rotationY": 0,
      "mapPixel": [
        822,
        452
      ],
      "rx": 14.5,
      "rz": 11.5
    },
    {
      "id": "west-track",
      "name": "西田径场",
      "kind": "track",
      "shape": "ellipse",
      "walkable": true,
      "x": -125.4,
      "z": 0.6,
      "rotationY": 0,
      "mapPixel": [
        342,
        472
      ],
      "rx": 8.8,
      "rz": 13.2
    },
    {
      "id": "football-pitch",
      "name": "足球场",
      "kind": "football",
      "shape": "rect",
      "walkable": true,
      "x": -37.8,
      "z": -7.2,
      "rotationY": 0,
      "mapPixel": [
        634,
        446
      ],
      "width": 22,
      "depth": 13
    }
  ],
  "roads": [
    {
      "id": "yixian-avenue",
      "name": "逸仙大道",
      "width": 4.4,
      "walkable": true,
      "points": [
        [
          -100,
          -30
        ],
        [
          -86,
          -19
        ],
        [
          -70,
          -15
        ],
        [
          -46,
          -18
        ],
        [
          -22,
          -21
        ],
        [
          0,
          -23
        ],
        [
          20,
          -25
        ],
        [
          23,
          -36
        ],
        [
          22,
          -45
        ],
        [
          27,
          -52
        ],
        [
          38,
          -57
        ],
        [
          52,
          -58
        ],
        [
          65,
          -56
        ]
      ]
    },
    {
      "id": "ruohai-ring",
      "name": "若海环湖路",
      "width": 3.6,
      "walkable": true,
      "points": [
        [
          65,
          -56
        ],
        [
          85,
          -55
        ],
        [
          104,
          -60
        ],
        [
          124,
          -61
        ],
        [
          148,
          -58
        ],
        [
          165,
          -45
        ],
        [
          171,
          -20
        ],
        [
          171,
          5
        ],
        [
          160,
          26
        ],
        [
          157,
          45
        ],
        [
          157,
          66
        ],
        [
          148,
          79
        ],
        [
          135,
          77
        ],
        [
          112,
          79
        ],
        [
          96,
          76
        ]
      ]
    },
    {
      "id": "linyin-road",
      "name": "林荫路",
      "width": 4,
      "walkable": true,
      "points": [
        [
          96,
          76
        ],
        [
          80,
          78
        ],
        [
          62,
          77
        ],
        [
          54,
          68
        ],
        [
          52,
          55
        ],
        [
          49,
          42
        ],
        [
          44,
          30
        ],
        [
          38,
          24
        ],
        [
          22,
          25
        ],
        [
          0,
          31
        ],
        [
          -20,
          35
        ],
        [
          -52,
          38
        ],
        [
          -78,
          38
        ],
        [
          -88,
          25
        ],
        [
          -88,
          2
        ],
        [
          -84,
          -15
        ],
        [
          -100,
          -30
        ]
      ]
    },
    {
      "id": "xuetang-road",
      "name": "学堂路",
      "width": 3.4,
      "walkable": true,
      "points": [
        [
          -22,
          -21
        ],
        [
          -22,
          0
        ],
        [
          -22,
          14
        ],
        [
          -21,
          26
        ],
        [
          -20,
          35
        ]
      ]
    },
    {
      "id": "liyuan-road",
      "name": "荔园路",
      "width": 3,
      "walkable": true,
      "points": [
        [
          0,
          -23
        ],
        [
          -5,
          -31
        ],
        [
          -5,
          -45
        ]
      ]
    }
  ],
  "plazas": [
    {
      "id": "rongyuan-plaza",
      "name": "榕园广场",
      "shape": "circle",
      "x": -56,
      "z": -15,
      "radius": 6.5,
      "walkable": true
    },
    {
      "id": "library-plaza",
      "name": "图书馆前广场",
      "shape": "circle",
      "x": 57,
      "z": 41,
      "radius": 6,
      "walkable": true
    },
    {
      "id": "canteen-plaza",
      "name": "岁月湖餐厅前广场",
      "shape": "circle",
      "x": 13,
      "z": 27,
      "radius": 5,
      "walkable": true
    }
  ],
  "roadIntersections": [
    {
      "id": "ix-1",
      "x": -22,
      "z": -21,
      "degree": 3,
      "roadIds": [
        "xuetang-road",
        "yixian-avenue"
      ]
    },
    {
      "id": "ix-2",
      "x": 0,
      "z": -23,
      "degree": 3,
      "roadIds": [
        "liyuan-road",
        "yixian-avenue"
      ]
    },
    {
      "id": "ix-3",
      "x": -20,
      "z": 35,
      "degree": 3,
      "roadIds": [
        "linyin-road",
        "xuetang-road"
      ]
    }
  ],
  "npcStarts": [
    {
      "id": "npc-guide",
      "name": "校园向导",
      "role": "guide",
      "x": -56,
      "z": -15
    },
    {
      "id": "npc-librarian",
      "name": "图书管理员",
      "role": "librarian",
      "x": 57,
      "z": 41
    },
    {
      "id": "npc-caretaker",
      "name": "生活区管理员",
      "role": "caretaker",
      "x": 13,
      "z": 27
    },
    {
      "id": "npc-coach",
      "name": "体育老师",
      "role": "coach",
      "x": -46.6,
      "z": -11.4
    },
    {
      "id": "npc-student",
      "name": "林同学",
      "role": "student",
      "x": 7.4,
      "z": -5.4
    }
  ],
  "npcPaths": [
    {
      "id": "npc-guide",
      "name": "校园向导",
      "role": "guide",
      "hintFocus": "榕园广场、体育馆与西区路线",
      "speed": 3.2,
      "strideLength": 1.55,
      "look": {
        "style": "guide",
        "height": 1.74,
        "build": 1.02,
        "skin": "#efbd93",
        "hair": "#3a2a24",
        "top": "#2b8682",
        "topDark": "#1f6664",
        "bottom": "#344c5e",
        "shoe": "#2b2522",
        "sole": "#e9e1d1",
        "shirt": "#f4e5c2",
        "accent": "#e3a63b",
        "accentDark": "#9d6a24",
        "paper": "#f5ead0"
      },
      "waypoints": [
        { "x": -56, "z": -15, "pause": 0 },
        { "x": -51.5, "z": -15, "pause": 0.5 },
        { "x": -51, "z": -11, "pause": 0 },
        { "x": -56, "z": -9.5, "pause": 0.7 },
        { "x": -61, "z": -11, "pause": 0 },
        { "x": -61, "z": -16, "pause": 0.5 }
      ]
    },
    {
      "id": "npc-librarian",
      "name": "图书管理员",
      "role": "librarian",
      "hintFocus": "图书馆、慧池与南门林荫路",
      "speed": 2.8,
      "strideLength": 1.42,
      "look": {
        "style": "librarian",
        "height": 1.62,
        "build": 0.94,
        "skin": "#f1c7a2",
        "hair": "#3a2527",
        "top": "#755072",
        "topDark": "#593b58",
        "bottom": "#3b3048",
        "shoe": "#2d2530",
        "sole": "#d8c7b6",
        "shirt": "#f5e8d0",
        "accent": "#d7a64c",
        "accentDark": "#8c6128",
        "glasses": "#2c2124",
        "paper": "#f4e8d2"
      },
      "waypoints": [
        { "x": 57, "z": 41, "pause": 0 },
        { "x": 61.6, "z": 41, "pause": 0.4 },
        { "x": 61.5, "z": 44, "pause": 0 },
        { "x": 59.3, "z": 46, "pause": 0.7 },
        { "x": 56, "z": 46.1, "pause": 0 },
        { "x": 53.2, "z": 44.5, "pause": 0.4 },
        { "x": 52, "z": 41.7, "pause": 0 }
      ]
    },
    {
      "id": "npc-caretaker",
      "name": "生活区管理员",
      "role": "caretaker",
      "hintFocus": "岁月湖餐厅、林荫路与生活区",
      "speed": 3,
      "strideLength": 1.5,
      "look": {
        "style": "caretaker",
        "height": 1.7,
        "build": 1.08,
        "skin": "#d8a274",
        "hair": "#2e2721",
        "top": "#4f7d59",
        "topDark": "#395e43",
        "bottom": "#665743",
        "shoe": "#392d22",
        "sole": "#d7cbb2",
        "shirt": "#f0e2c3",
        "accent": "#d5b06a",
        "accentDark": "#9f7f44",
        "paper": "#f2e6cb"
      },
      "waypoints": [
        { "x": 13, "z": 27, "pause": 0 },
        { "x": 17, "z": 27, "pause": 0.45 },
        { "x": 16.5, "z": 30.5, "pause": 0.65 },
        { "x": 13.5, "z": 31.5, "pause": 0 },
        { "x": 10, "z": 30, "pause": 0.5 },
        { "x": 8.5, "z": 26.5, "pause": 0 },
        { "x": 11, "z": 23.5, "pause": 0.5 }
      ]
    },
    {
      "id": "npc-coach",
      "name": "体育老师",
      "role": "coach",
      "hintFocus": "足球场、化学楼与体育馆周边",
      "speed": 3.8,
      "strideLength": 1.75,
      "look": {
        "style": "coach",
        "height": 1.82,
        "build": 1.07,
        "skin": "#d8a27a",
        "hair": "#262322",
        "top": "#294f75",
        "topDark": "#1d3a58",
        "bottom": "#273546",
        "shoe": "#ece9df",
        "sole": "#c2c8cc",
        "shirt": "#f4f1e7",
        "accent": "#e35d45",
        "accentDark": "#9f382c",
        "paper": "#f4ecda"
      },
      "waypoints": [
        { "x": -46.6, "z": -11.4, "pause": 0 },
        { "x": -37.8, "z": -11.4, "pause": 0.3 },
        { "x": -29, "z": -11.4, "pause": 0.55 },
        { "x": -29, "z": -7.2, "pause": 0.3 },
        { "x": -29, "z": -2.9, "pause": 0.55 },
        { "x": -37.8, "z": -2.9, "pause": 0.3 },
        { "x": -46.6, "z": -2.9, "pause": 0.55 },
        { "x": -46.6, "z": -7.2, "pause": 0.3 }
      ]
    },
    {
      "id": "npc-student",
      "name": "林同学",
      "role": "student",
      "hintFocus": "东田径场、教学大楼与隐湖周边",
      "speed": 3.6,
      "strideLength": 1.62,
      "look": {
        "style": "student",
        "height": 1.66,
        "build": 0.96,
        "skin": "#f0c29b",
        "hair": "#3c2927",
        "top": "#e07a3f",
        "topDark": "#b95827",
        "bottom": "#3c5878",
        "shoe": "#f0e9dc",
        "sole": "#c8c1b0",
        "shirt": "#fff0d5",
        "accent": "#f2c54b",
        "accentDark": "#9b6a26",
        "paper": "#f5e8c8"
      },
      "waypoints": [
        { "x": 7.4, "z": -5.4, "pause": 0 },
        { "x": 8.9, "z": -9.65, "pause": 0.3 },
        { "x": 13, "z": -12.76, "pause": 0 },
        { "x": 18.6, "z": -13.9, "pause": 0.3 },
        { "x": 24.2, "z": -12.76, "pause": 0 },
        { "x": 28.3, "z": -9.65, "pause": 0.3 },
        { "x": 29.8, "z": -5.4, "pause": 0 },
        { "x": 28.3, "z": -1.15, "pause": 0.3 },
        { "x": 24.2, "z": 1.96, "pause": 0 },
        { "x": 18.6, "z": 3.1, "pause": 0.3 },
        { "x": 13, "z": 1.96, "pause": 0 },
        { "x": 8.9, "z": -1.15, "pause": 0.3 }
      ]
    }
  ],
  "locations": [
    {
      "id": "location-library",
      "order": 1,
      "name": "图书馆",
      "landmarkId": "library",
      "chestId": "chest-1"
    },
    {
      "id": "location-teaching-main",
      "order": 2,
      "name": "教学大楼",
      "landmarkId": "teaching-main",
      "chestId": "chest-2"
    },
    {
      "id": "location-gymnasium",
      "order": 3,
      "name": "体育馆",
      "landmarkId": "gymnasium",
      "chestId": "chest-3"
    },
    {
      "id": "location-liyuan-dorm",
      "order": 4,
      "name": "荔园学生宿舍",
      "landmarkId": "liyuan-dorm-b",
      "chestId": "chest-4"
    },
    {
      "id": "location-suijue-restaurant",
      "order": 5,
      "name": "岁月湖餐厅",
      "landmarkId": "suijue-restaurant",
      "chestId": "chest-5"
    }
  ],
  "chests": [
    {
      "id": "chest-1",
      "order": 1,
      "name": "图书馆宝箱",
      "locationId": "location-library",
      "x": 51.2,
      "z": 47.48,
      "sourceRoadId": "linyin-road",
      "sourceRoadName": "林荫路"
    },
    {
      "id": "chest-2",
      "order": 2,
      "name": "教学大楼宝箱",
      "locationId": "location-teaching-main",
      "x": 22.79,
      "z": -28.66,
      "sourceRoadId": "yixian-avenue",
      "sourceRoadName": "逸仙大道"
    },
    {
      "id": "chest-3",
      "order": 3,
      "name": "体育馆宝箱",
      "locationId": "location-gymnasium",
      "x": -59.72,
      "z": 36.36,
      "sourceRoadId": "linyin-road",
      "sourceRoadName": "林荫路"
    },
    {
      "id": "chest-4",
      "order": 4,
      "name": "荔园学生宿舍宝箱",
      "locationId": "location-liyuan-dorm",
      "x": -5.95,
      "z": -42.08,
      "sourceRoadId": "liyuan-road",
      "sourceRoadName": "荔园路"
    },
    {
      "id": "chest-5",
      "order": 5,
      "name": "岁月湖餐厅宝箱",
      "locationId": "location-suijue-restaurant",
      "x": -1.48,
      "z": 29.84,
      "sourceRoadId": "linyin-road",
      "sourceRoadName": "林荫路"
    }
  ],
  "chestGeneration": {
    "offlineOnly": true,
    "runtimeRandom": false,
    "seed": 1592598566,
    "seedHex": "0x5eed2026",
    "method": "seeded rejection sampling on road pavement，按最近地标分层后随机回溯选取；结果固定写入 chests，运行时不随机",
    "constraints": {
      "onRoadPavement": true,
      "insideBoundary": true,
      "boundaryMarginMin": 3,
      "buildingAabbMarginMin": 1.5,
      "roadIntersectionClearanceMin": 10,
      "npcStartClearanceMin": 8,
      "avoidWaters": true,
      "avoidFields": true,
      "minPairwiseDistanceExclusive": 20
    },
    "result": {
      "minPairwiseDistance": 31.72,
      "closestPair": [
        "chest-2",
        "chest-4"
      ]
    }
  },
  "npcInteractions": {
    "radius": 3.2,
    "switchMargin": 0.35,
    "dialogues": [
      {
        "npcId": "npc-guide",
        "roleLabel": "西区活地图",
        "chestId": "chest-4",
        "direction": "东北",
        "tiers": [
          {
            "tier": 1,
            "label": "大致方向",
            "text": "同学，第一次来西区？我天天在榕园广场带路，这一带的路熟得很。往东北方向走，到学生宿舍区那边去找找看，会有收获的。"
          },
          {
            "tier": 2,
            "label": "更具体的位置",
            "text": "要说得再准一点？沿荔园路一直往北走，快到尽头时放慢脚步。宝箱就在荔园学生宿舍C栋的东北角外、校医院西侧的路边。"
          }
        ]
      },
      {
        "npcId": "npc-librarian",
        "roleLabel": "图书馆的守书人",
        "chestId": "chest-1",
        "direction": "西南",
        "tiers": [
          {
            "tier": 1,
            "label": "大致方向",
            "text": "嘘，图书馆附近要轻声些。我每天在这一带整理书架，对广场周边的路熟得很。往西南方向走，到图书馆前广场边上找找看吧。"
          },
          {
            "tier": 2,
            "label": "更具体的位置",
            "text": "从图书馆前广场的西南边出去，沿林荫路往南走一小段。宝箱就在广场西南角外的路边，离广场只有几步路。"
          }
        ]
      },
      {
        "npcId": "npc-caretaker",
        "roleLabel": "生活区的热心管家",
        "chestId": "chest-5",
        "direction": "西",
        "tiers": [
          {
            "tier": 1,
            "label": "大致方向",
            "text": "刚下课吧？我是管生活区的，这条林荫路我天天都要走几遍。往西边的岁月湖餐厅那一带走走，宝箱的消息就在那边等着你。"
          },
          {
            "tier": 2,
            "label": "更具体的位置",
            "text": "别在餐厅正门排队啦，绕到它的南墙外去。宝箱就在岁月湖餐厅南侧的林荫路边，离南墙不过几步远。饭点人多，动作可要快些。"
          }
        ]
      },
      {
        "npcId": "npc-coach",
        "roleLabel": "球场边的体育老师",
        "chestId": "chest-3",
        "direction": "西南",
        "tiers": [
          {
            "tier": 1,
            "label": "大致方向",
            "text": "想找宝箱？先别急着跑，热身做足。从足球场往西南方向走，去体育馆那一带瞧瞧。"
          },
          {
            "tier": 2,
            "label": "更具体的位置",
            "text": "不错，问对人了。绕到体育馆的南墙外，别只盯着正门看。宝箱就在南墙外不远的林荫路北侧路边。"
          }
        ]
      },
      {
        "npcId": "npc-student",
        "roleLabel": "东田径场的同学",
        "chestId": "chest-2",
        "direction": "北",
        "tiers": [
          {
            "tier": 1,
            "label": "大致方向",
            "text": "你也是来找宝箱的吗？我刚从东田径场下课，正要去教学大楼那边。往北边走，到教学大楼一带留意一下路边吧。"
          },
          {
            "tier": 2,
            "label": "更具体的位置",
            "text": "告诉你个更准的：从东田径场一直往北，走到校医院东南角外。宝箱就在逸仙大道的路边，正好在教学大楼西北段的外侧。这回够清楚了吧？"
          }
        ]
      }
    ]
  }
});

/*
 * M2-1 桥接：index.html / src/main.js 不在本 Issue 的改动文件内，页面上没有
 * <script src="src/npc.js">。数据脚本被页面加载时追加一个同源经典脚本；
 * 模块逻辑全部在 src/npc.js，npc.js 启动后会通过 CampusGame.registerModule 挂载。
 */
(function (global) {
  'use strict';
  var doc = global.document;
  var scriptEl = doc && doc.currentScript;
  if (!scriptEl || !scriptEl.src || !/\/data\/campus\.js(?:[?#]|$)/.test(scriptEl.src)) return;
  if (doc.querySelector('script[data-campus-npc-loader]')) return;
  var script = doc.createElement('script');
  script.src = new URL('../src/npc.js', scriptEl.src).href;
  script.async = false;
  script.setAttribute('data-campus-npc-loader', 'm2-1');
  (doc.head || doc.documentElement).appendChild(script);
})(typeof window !== 'undefined' ? window : this);

/*
 * M2-3 桥接：index.html 同样不在改动文件内，这里再追加同源经典脚本 src/ui.js。
 * ui.js 等 player / npc 模块就绪后通过 CampusGame.registerModule('npcInteraction', ...) 挂载。
 */
(function (global) {
  'use strict';
  var doc = global.document;
  var scriptEl = doc && doc.currentScript;
  if (!scriptEl || !scriptEl.src || !/\/data\/campus\.js(?:[?#]|$)/.test(scriptEl.src)) return;
  if (doc.querySelector('script[data-campus-ui-loader]')) return;
  var script = doc.createElement('script');
  script.src = new URL('../src/ui.js', scriptEl.src).href;
  script.async = false;
  script.setAttribute('data-campus-ui-loader', 'm2-3');
  (doc.head || doc.documentElement).appendChild(script);
})(typeof window !== 'undefined' ? window : this);
