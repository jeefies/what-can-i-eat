/**
 * 「大区域」（抽取第一段）配置。
 * 数据包（resources/tongji-jiading）里的区域按此分组；分组不属于数据包本身。
 * 大区域 id 同时作为数据库 zones 表主键。
 */
export interface GroupDef {
  id: string;
  name: string;
  description: string;
  /** 数据包 zone.id 列表 */
  packZoneIds: string[];
  /** 发起抽取时默认选中 */
  defaultSelected: boolean;
}

export const GROUPS: GroupDef[] = [
  {
    id: "g-campus",
    name: "校内餐厅",
    description: "春禾苑、秋谷苑、夏菽苑、西北风味餐厅",
    packZoneIds: [
      "zone-chunheyuan",
      "zone-qiuguyuan",
      "zone-xiashuyuan",
      "zone-xibeifengwei",
    ],
    defaultSelected: true,
  },
  {
    id: "g-xintiandi",
    name: "同济新天地",
    description: "校内商业街",
    packZoneIds: ["zone-tongjixintiandi"],
    defaultSelected: true,
  },
  {
    id: "g-lvyuanlu",
    name: "绿苑路",
    description: "骑车可达的绿苑路沿街餐厅",
    packZoneIds: ["zone-lvyuanlu"],
    defaultSelected: true,
  },
  {
    id: "g-jiashi",
    name: "嘉实",
    description: "嘉实生活广场",
    packZoneIds: ["zone-jiashiguangchang"],
    defaultSelected: true,
  },
  {
    id: "g-jiaoxuequ",
    name: "教学区",
    description: "安楼肯德基",
    packZoneIds: ["zone-jiaoxuequ"],
    defaultSelected: false,
  },
  {
    id: "g-jiatinghui",
    name: "嘉亭荟",
    description: "嘉亭荟城市生活广场",
    packZoneIds: ["zone-jiatinghui"],
    defaultSelected: false,
  },
  {
    id: "g-wanda",
    name: "万达",
    description: "嘉定新城万达广场",
    packZoneIds: ["zone-jiadingwanda"],
    defaultSelected: false,
  },
  {
    id: "g-nanxiang",
    name: "南翔印象城",
    description: "南翔印象城 MEGA",
    packZoneIds: ["zone-nanxiangyinxiangcheng"],
    defaultSelected: false,
  },
  {
    id: "g-wujiaochang",
    name: "五角场",
    description: "合生汇、万达、百联又一城、大学路等",
    packZoneIds: ["zone-wujiaochang"],
    defaultSelected: false,
  },
];

/** 周四彩蛋使用的肯德基（教学区店） */
export const KFC_UNIT_ID = "jiaoxuequ-kfc";
