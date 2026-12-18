/** 业务枚举常量（与前端、数据库 CHECK 约束保持一致） */
export const SCENES = ['general', 'starry', 'sunrise', 'sunset', 'moon', 'portrait', 'cloudsea'];
export const SCENE_LABELS = {
  general: '日常 / 随拍',
  starry: '星空 / 银河',
  sunrise: '朝霞 / 日出',
  sunset: '晚霞 / 日落',
  moon: '赏月 / 拍月',
  portrait: '人像',
  cloudsea: '云海 / 山景',
};
export const PLAN_STATUSES = ['draft', 'planned', 'completed', 'canceled'];
export const PLAN_STATUS_LABELS = {
  draft: '草稿',
  planned: '待拍摄',
  completed: '已完成',
  canceled: '已取消',
};
/** 允许的状态流转（核心业务状态机） */
export const PLAN_TRANSITIONS = {
  draft: ['planned', 'canceled'],
  planned: ['completed', 'canceled', 'draft'],
  completed: ['planned'],
  canceled: ['planned', 'draft'],
};
export const ARTICLE_CATEGORIES = ['tips', 'celestial', 'notice'];
export const ARTICLE_CATEGORY_LABELS = {
  tips: '摄影技巧',
  celestial: '天象预告',
  notice: '公告',
};
