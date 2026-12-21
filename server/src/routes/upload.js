/**
 * routes/upload.js —— 图片上传（头像 / 作品图）
 * 思路：multer 落盘到 config.uploadDir，文件名用「时间戳 + 随机串」避免重名；
 * 只允许 jpg/jpeg/png/webp/gif 且不超过 5MB；接口要求登录，返回 /uploads/xxx 相对地址，
 * 客户端再拼上后端地址访问（见 client/src/utils/config.js 的 resolveAssetUrl）。
 */
import express from 'express';
import multer from 'multer';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { config } from '../config.js';
import { authRequired } from '../auth.js';
import { ApiError } from '../utils/validate.js';

const router = express.Router();

fs.mkdirSync(config.uploadDir, { recursive: true });

const ALLOWED_EXT = new Set(['.jpg', '.jpeg', '.png', '.webp', '.gif']);

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, config.uploadDir),
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXT.has(ext) ? ext : '.jpg';
    cb(null, `${Date.now()}_${crypto.randomBytes(6).toString('hex')}${safeExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    if (!file.mimetype.startsWith('image/') || !ALLOWED_EXT.has(ext)) {
      return cb(new ApiError('仅支持 jpg / jpeg / png / webp / gif 图片', 400, 'INVALID_FILE_TYPE'));
    }
    return cb(null, true);
  },
});

/**
 * POST /api/upload  上传图片（作品图 / 头像），字段名 file，最大 5MB
 * 返回 { url: '/uploads/xxx.jpg' }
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
    if (!req.file) return res.status(400).json({ error: '请选择要上传的图片（字段名 file）', code: 'NO_FILE' });
    return res.status(201).json({ url: `/uploads/${req.file.filename}`, size: req.file.size });
  });
});

export default router;
