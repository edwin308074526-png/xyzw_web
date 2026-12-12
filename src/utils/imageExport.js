/**
 * 判断是否为移动端设备，移动端才使用系统分享
 * @returns {boolean} 是否移动端
 */
const isMobileDevice = () => {
  const ua = navigator.userAgent || "";
  if (
    /Android|iPhone|iPad|iPod|Mobile|HarmonyOS|MicroMessenger/i.test(ua) ||
    navigator.userAgentData?.mobile === true
  ) {
    return true;
  }
  return false;
};

const canvasToBlob = (canvas) =>
  new Promise((resolve) => {
    if (typeof canvas.toBlob !== "function") {
      resolve(null);
      return;
    }
    try {
      canvas.toBlob((blob) => resolve(blob), "image/png");
    } catch (error) {
      console.error("Canvas转换Blob失败:", error);
      resolve(null);
    }
  });

/**
 * 将Canvas导出为图片并下载
 * 桌面端直接下载文件，移动端优先系统分享、失败后回退下载
 * @param {HTMLCanvasElement} canvas - canvas元素
 * @param {string} filename - 文件名
 * @returns {Promise<boolean>} 是否成功触发导出
 */
export const downloadCanvasAsImage = async (canvas, filename) => {
  const blob = await canvasToBlob(canvas);

  if (!blob) {
    // toBlob 失败时回退到 DataURL，仍失败则抛错交由调用方提示
    downloadDataURL(canvas, filename);
    return true;
  }

  // 仅在移动端尝试系统分享；桌面端直接下载，避免分享面板顶替文件下载
  if (
    isMobileDevice() &&
    typeof navigator.share === "function" &&
    typeof navigator.canShare === "function"
  ) {
    try {
      const file = new File([blob], filename, {
        type: blob.type || "image/png",
      });
      if (navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: "分享图片", text: filename });
        return true;
      }
    } catch (error) {
      console.warn("系统分享不可用，改为下载图片:", error);
    }
  }

  downloadBlob(blob, filename);
  return true;
};

const downloadBlob = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.style.display = "none";

  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
  }

  // 大图下载需要时间，过早释放 URL 可能导致下载中断
  setTimeout(() => URL.revokeObjectURL(url), 60 * 1000);
};

const downloadDataURL = (canvas, filename) => {
  let imgUrl;
  try {
    imgUrl = canvas.toDataURL("image/png");
  } catch (error) {
    console.error("DataURL导出失败:", error);
    throw new Error("图片导出失败，画布可能过大或被跨域图片污染");
  }

  const link = document.createElement("a");
  link.href = imgUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    document.body.removeChild(link);
  }
};
