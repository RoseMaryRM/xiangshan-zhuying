/**
 * routes/upload.js —— 图片上传（头像 / 作品图 / 资讯封面）
 *
 * 思路（云端部署方案 A：dataURL 入库）：
 *  - 免费 PaaS 的本地磁盘是临时文件系统（休眠/重启/部署即清空），不能再把图片落盘；
 *  - 改用 multer 内存存储接住上传文件 → 校验类型与大小 → 转成 `data:image/xxx;base64,...` 字符串返回，
 *    客户端把返回值直接写进 users.avatar_url / plan_records.media_url / articles.cover_url，
 *    图片随数据库一起持久化（Turso 免费额度足够存小图），不依赖任何对象存储；
 *  - 客户端读图时 resolveAssetUrl 对 data: 开头原样返回，<image> 可直接显示；
 *  - 限制：只允许 jpg/jpeg/png/webp/gif 且不超过 5MB；接口要求登录；前端上传前已用 canvas 压缩到约 30~120KB。
 *  - 兼容旧数据：历史上传的 /uploads/xxx 仍由 app.js 的静态目录继续提供访问。
 */
import express from 'express';
import multer from 'multer';
import path from 'node:path';
import { authRequired } from '../auth.js';
import { ApiError } from '../utils/validate.js';

const router = express.Router();

// 允许的扩展名 → 对应的 MIME（按扩展名决定 dataURL 的 MIME，避免伪造 Content-Type）
const MIME_BY_EXT = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!file.mimetype.startsWith('image/') || !MIME_BY_EXT[ext]) {
      return cb(new ApiError('仅支持 jpg / jpeg / png / webp / gif 图片', 400, 'INVALID_FILE_TYPE'));
    }
    return cb(null, true);
  },
});

/**
 * POST /api/upload  上传图片（作品图 / 头像 / 资讯封面），字段名 file，最大 5MB
 * 返回 { url: 'data:image/jpeg;base64,...', size, mime }
 */
router.post('/', authRequired, (req, res) => {
  upload.single('file')(req, res, (err) => {
    if (err) {
      if (err instanceof ApiError) return res.status(err.status).json({ error: err.message, code: err.code });
      if (err.name === 'MulterError') {
        const msg = err.code === 'LIMIT_FILE_SIZE' ? '图片不能超过 5MB' : `上传失败：${err.message}`;
        return res.status(413).json({ error: msg, code: err.code });
      }
      return res.status(400).json({ error: '上传失败', code: 'UPLOAD_FAILED' });
    }
    if (!req.file || !req.file.buffer || !req.file.size) {
      return res.status(400).json({ error: '请选择要上传的图片（字段名 file）', code: 'NO_FILE' });
    }
    const ext = path.extname(req.file.originalname || '').toLowerCase();
    const mime = MIME_BY_EXT[ext] || 'image/jpeg';
    const dataUrl = `data:${mime};base64,${req.file.buffer.toString('base64')}`;
    return res.status(201).json({ url: dataUrl, size: req.file.size, mime });
  });
});

export default router;
