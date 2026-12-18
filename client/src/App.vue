<script>
export default {
  onLaunch() {
    console.log('[向山逐影] App 启动')
  },
}
</script>

<style lang="scss">
/* 全局样式 */
page {
  background-color: #f7f8fa;
  color: #1f2329;
  font-size: 28rpx;
  line-height: 1.6;
}

view,
text,
scroll-view,
button,
input,
textarea {
  box-sizing: border-box;
}

/* 通用工具类 */
.flex {
  display: flex;
  align-items: center;
}
.flex-between {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.flex-col {
  display: flex;
  flex-direction: column;
}
.flex-1 {
  flex: 1;
  min-width: 0;
}
.text-ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
