<template>
  <div class="legion-war-map-container">
    <div class="legion-war-map-card">
      <div v-if="!isAccessible" class="access-denied-container">
        <n-result
          status="403"
          title="暂未开放"
          description="该功能仅在特定时间开放"
        >
          <template #footer>
            <div class="access-denied-info">
              <p>开放时间：</p>
              <p>1. 每月前四周的周六 19:55 - 21:00</p>
              <p>2. 每月第四周的周日 19:55 - 21:30</p>
              <p>3. 2026年3月年赛特殊开放</p>
            </div>
          </template>
        </n-result>
      </div>
      <template v-else>
        <!-- 头部信息区 -->
        <div class="header-section">
          <div class="header-left">
            <img
              src="/icons/moonPalace.png"
              alt="盐场图标"
              class="header-icon"
            />
            <div class="header-title">
              <h2>盐场实时地图</h2>
              <p>获取盐场位置分布</p>
            </div>
          </div>

          <!-- 数据统计区 -->
          <div class="stats-section">
            <div class="stat-item">
              <span class="stat-label">连接状态:</span>
              <n-tag :type="isConnected ? 'success' : 'error'">
                {{ isConnected ? "已连接" : "未连接" }}
              </n-tag>
            </div>
            <div class="stat-item">
              <span class="stat-label">战场数据:</span>
              <n-tag :type="battlefieldId ? 'success' : 'error'">{{
                battlefieldId ? "已成功获取战场数据" : "未获取到战场数据"
              }}</n-tag>
            </div>
            <div class="stat-item">
              <n-button
                size="small"
                :type="isEntireBattlefield ? 'success' : 'warning'"
                :loading="connecting"
                @click="toggleBattlefieldEntry"
              >
                <template #icon>
                  <n-icon>
                    <LogInOutline />
                  </n-icon>
                </template>
                {{ isEntireBattlefield ? "已进入战场" : "进入战场" }}
              </n-button>
              <n-button
                size="small"
                type="primary"
                :disabled="!isConnected && !isEntireBattlefield"
                @click="refreshData"
                style="margin-right: 8px"
              >
                <template #icon>
                  <n-icon>
                    <RefreshOutline />
                  </n-icon>
                </template>
                刷新数据
              </n-button>
              <n-button
                size="small"
                type="info"
                :loading="exporting"
                @click="exportImage"
                :disabled="!validData"
              >
                <template #icon>
                  <n-icon>
                    <ImageOutline />
                  </n-icon>
                </template>
                导出图片
              </n-button>
            </div>
          </div>
        </div>

        <!-- 主要内容区：地图 + 侧边栏 -->
        <div class="main-content-layout">
          <!-- 地图区域 -->
          <div class="map-container-wrapper">
            <div class="map-container">
              <canvas ref="legionWarMapDom" class="mapCanvas"></canvas>
            </div>

            <div v-if="!validData" class="empty-state-overlay">
              <div class="empty-content">
                <template v-if="connecting">
                  <n-spin size="large" />
                  <p>正在连接战场...</p>
                </template>
                <template v-else-if="isConnected">
                  <n-spin size="large" />
                  <p>正在获取地图数据...</p>
                </template>
                <template v-else>
                  <n-icon size="48" color="#ccc">
                    <MapOutline />
                  </n-icon>
                  <p>暂无地图数据，请手动刷新数据</p>
                </template>
              </div>
            </div>
          </div>

          <!-- 右侧信息栏 -->
          <div
            class="side-info-panel"
            v-if="validData && sortedLegions.length > 0"
          >
            <div class="legion-list">
              <template
                v-for="(group, groupName) in friendFoeGroups"
                :key="groupName"
              >
                <div
                  v-if="group.length > 0"
                  class="alliance-group"
                  :style="{ flexGrow: group.length }"
                >
                  <div class="group-header">
                    <span
                      class="group-name"
                      :style="{ color: getFriendFoeColor(groupName) }"
                      >{{ groupName }}</span
                    >
                    <span class="group-count">({{ group.length }})</span>
                  </div>
                  <div
                    v-for="legion in group"
                    :key="legion.id"
                    class="legion-item"
                    :style="{
                      borderLeftColor: getFriendFoeColor(legion.friendFoe),
                    }"
                  >
                    <div class="rank-badge">
                      {{ legion.rank }}
                    </div>
                    <div class="legion-info">
                      <div class="legion-name" :title="legion.name">
                        <span class="legion-id">[{{ legion.serverId }}]</span>
                        {{ legion.name }}
                      </div>
                      <div class="legion-stats">
                        <span class="stat-red">红: {{ legion.redCount }}</span>
                      </div>
                    </div>
                  </div>
                </div>
              </template>
            </div>
          </div>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup>
import {
  ImageOutline,
  LogInOutline,
  MapOutline,
  RefreshOutline,
} from "@vicons/ionicons5";
import html2canvas from "html2canvas";
import { useMessage } from "naive-ui";
import { storeToRefs } from "pinia";
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { useLegionWarStore } from "@/stores/legionWarStore";
import { useTokenStore } from "@/stores/tokenStore";
import { getLastSaturday, isLegionWarAccessible } from "@/utils/clubBattleUtils";
import { allianceincludes } from "@/utils/clubWarrankUtils";
import { getCurrentTimeByFormat } from "@/utils/DateTimeUtils";
import { roadPointList } from "@/utils/legionWar";

const message = useMessage();
useTokenStore();
const legionWarStore = useLegionWarStore();

const isAccessible = ref(isLegionWarAccessible());

// Store 状态
const {
  isConnected,
  connecting,
  validData,
  battlefieldId,
  legionDetails,
  isJoined: isEntireBattlefield,
} = storeToRefs(legionWarStore);

// 本地状态
const legionWarMapDom = ref(null);
let ctx = null;
let resizeHandler = null;

// alias for compatibility if needed, but we use isEntireBattlefield in template

const exporting = ref(false);

const exportImage = async () => {
  const element = document.querySelector(
    ".legion-war-map-card .main-content-layout",
  );
  if (!element) {
    message.error("未找到导出内容");
    return;
  }

  exporting.value = true;
  try {
    const elementRect = element.getBoundingClientRect();

    // 以地图内容底部与右侧俱乐部列表底部中的较大值为准，去掉下方多余空白且不裁切地图
    let exportHeight = elementRect.height;
    const listEl = element.querySelector(".legion-list");
    const firstGroup = listEl?.firstElementChild;
    const lastGroup = listEl?.lastElementChild;
    if (listEl && firstGroup && lastGroup) {
      const listStyle = getComputedStyle(listEl);
      const paddingTop = Number.parseFloat(listStyle.paddingTop) || 0;
      const paddingBottom = Number.parseFloat(listStyle.paddingBottom) || 0;
      const listTop = listEl.getBoundingClientRect().top - elementRect.top;
      const listBottom =
        listTop +
        (lastGroup.getBoundingClientRect().bottom -
          firstGroup.getBoundingClientRect().top) +
        paddingTop +
        paddingBottom;
      exportHeight = Math.min(
        elementRect.height,
        Math.max(listBottom, mapContentBottom),
      );
    }

    const canvas = await html2canvas(element, {
      useCORS: true,
      scale: 2, // Higher quality
      backgroundColor: "#ffffff",
      ignoreElements: (el) => el.classList.contains("no-export"),
    });

    // 按右侧信息的底部高度裁剪画布
    const scale = elementRect.width ? canvas.width / elementRect.width : 1;
    const cropHeight = Math.round(exportHeight * scale);
    let outputCanvas = canvas;
    if (cropHeight > 0 && cropHeight < canvas.height) {
      outputCanvas = document.createElement("canvas");
      outputCanvas.width = canvas.width;
      outputCanvas.height = cropHeight;
      const outputCtx = outputCanvas.getContext("2d");
      outputCtx.fillStyle = "#ffffff";
      outputCtx.fillRect(0, 0, outputCanvas.width, outputCanvas.height);
      outputCtx.drawImage(canvas, 0, 0);
    }

    const link = document.createElement("a");
    link.download = `盐场地图_${getCurrentTimeByFormat("yyyyMMdd_HHmmss")}.png`;
    link.href = outputCanvas.toDataURL("image/png");
    link.click();
    message.success("导出成功");
  } catch (error) {
    console.error("导出失败:", error);
    message.error("导出失败");
  } finally {
    exporting.value = false;
  }
};

// 俱乐部排序
const sortedLegions = computed(() => {
  if (!validData.value || !validData.value.legionInfo) return [];

  // 将对象转换为数组并排序
  // 排序规则：红度 > 战力 > ID
  const list = Object.values(validData.value.legionInfo).map((legion) => {
    // 尝试获取公告信息，如果还没有详情则为空
    const detail = legionDetails.value[legion.id] || {};
    // 根据公告判断联盟
    const alliance = detail.announcement
      ? allianceincludes(detail.announcement)
      : "未知联盟";

    // 优先使用详情中的红淬数据
    const redCount =
      detail.quenchNum !== undefined ? detail.quenchNum : legion.redCount;

    return {
      ...legion,
      announcement: detail.announcement || "",
      alliance,
      redCount,
    };
  });

  return list.sort((a, b) => {
    // 1. 红度降序
    if (b.redCount !== a.redCount) {
      return b.redCount - a.redCount;
    }
    // 2. 战力降序 (如果有)
    if (b.power && a.power && b.power !== a.power) {
      return b.power - a.power;
    }
    // 3. ID 升序
    return Number.parseInt(a.id) - Number.parseInt(b.id);
  });
});

// 监听数据变化以重绘地图
watch(
  validData,
  (newVal) => {
    if (newVal) {
      nextTick(() => {
        resizeAndRedraw();
      });
    }
  },
  { deep: true },
);

// 监听联盟详情数据变化以重绘地图（因为颜色依赖于详情中的公告）
watch(
  legionDetails,
  () => {
    nextTick(() => {
      resizeAndRedraw();
    });
  },
  { deep: true },
);

// 监听连接状态变化
watch(isConnected, (newVal) => {
  if (!newVal) {
    // 断开连接后，重新绘制基础地图
    nextTick(() => {
      resizeAndRedraw();
    });
  }
});

// 敌友标记（与样式三共用本地存储，按最近周六归档）
const FRIEND_FOE_STORAGE_PREFIX = "club_warrank_friend_foe_v2_";
const friendFoeColors = {
  结盟: "#18a058",
  敌对: "#d03050",
  未标记: "#9ca3af",
};

const getFriendFoeMap = () => {
  try {
    const stored = localStorage.getItem(
      `${FRIEND_FOE_STORAGE_PREFIX}${getLastSaturday()}`,
    );
    return stored ? JSON.parse(stored) : {};
  } catch {
    return {};
  }
};

const getLegionFriendFoe = (legion, map = getFriendFoeMap()) => {
  const value = map[legion.id] ?? map[legion.legionId];
  return friendFoeColors[value] ? value : "未标记";
};

const getFriendFoeColor = (friendFoe) =>
  friendFoeColors[friendFoe] || friendFoeColors["未标记"];

// 按敌友分组展示俱乐部列表：结盟 → 敌对 → 未标记
const friendFoeGroups = computed(() => {
  const groups = {
    结盟: [],
    敌对: [],
    未标记: [],
  };
  const map = getFriendFoeMap();

  sortedLegions.value.forEach((legion, index) => {
    const friendFoe = getLegionFriendFoe(legion, map);
    // 按红数量排行（sortedLegions 已按红数降序）
    groups[friendFoe].push({ ...legion, friendFoe, rank: index + 1 });
  });

  return groups;
});

// Canvas 相关配置
const dpr = window.devicePixelRatio || 1;
let hexSize = 15.5;
const gap = 0.5; // 方块之间保留细微缝隙
let hexWidth = 2 * hexSize;
let hexHeight = Math.sqrt(3) * hexSize;
// 地图绘制偏移与内容底部（用于让地图在画布中居中并参与导出裁剪）
let mapOffsetX = 0;
let mapOffsetY = 0;
let mapContentBottom = 0;
const leftMaxPoint = [0, 0];

// 颜色映射
const typeBg = (type) => {
  switch (type) {
    case 1:
      return "#4477CE"; // 30分 - 小 - 蓝色
    case 2:
      return "#D835D8"; // 50分 - 中 - 粉紫色
    case 3:
      return "#F9B500"; // 80分 - 大 - 金色
    case 4:
      return "#D21E1E"; // 大本营 - 本 - 红色
    case 5:
      return "#2B2B2B"; // 100分 - 城 - 深灰色
    case 6:
      return "#000000"; // 核心 - 黑
    case 9:
      return "#4477CE"; // 道路 - 蓝色
    default:
      return "#cccccc";
  }
};

// 标签映射
const typeLabel = (type) => {
  switch (type) {
    case 1:
      return "小";
    case 2:
      return "中";
    case 3:
      return "大";
    case 4:
      return "本";
    case 5:
      return "城";
    case 6:
      return "核";
    default:
      return "";
  }
};

// 绘制六边形
const drawHexagon = (x, y, color) => {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const angle = ((2 * Math.PI) / 6) * i;
    const px = x + hexSize * Math.cos(angle);
    const py = y + hexSize * Math.sin(angle);
    i === 0 ? ctx.moveTo(px, py) : ctx.lineTo(px, py);

    if (px >= leftMaxPoint[0]) leftMaxPoint[0] = px;
    if (py >= leftMaxPoint[1]) leftMaxPoint[1] = py;
  }
  ctx.closePath();

  // 填充背景
  ctx.fillStyle = color;
  ctx.fill();

  // 描边
  ctx.strokeStyle = "#ffffff"; // 白色边框
  ctx.lineWidth = 1;
  ctx.stroke();
};

// 绘制文字
const drawText = (x, y, text, color = "#fff", fontSize = 10) => {
  ctx.fillStyle = color;
  ctx.font = `bold ${fontSize}px Microsoft Yahei`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y);
};

// 在建筑上方绘制圆角文字标签（俱乐部标记与四圣祝福标记共用同一套样式）
const drawLabelAbove = (x, y, text, bgColor) => {
  ctx.font = "bold 12px Microsoft Yahei";
  const textWidth = ctx.measureText(text).width;
  const padding = 10;
  const height = 24;
  const bgX = x - textWidth / 2 - padding / 2;
  // 标签紧贴六边形顶部上方，避免方块放大后与标签重叠
  const bgY = y - hexHeight / 2 - height - 2;
  const bgWidth = textWidth + padding;

  ctx.fillStyle = bgColor;
  const r = 4;
  ctx.beginPath();
  ctx.moveTo(bgX + r, bgY);
  ctx.arcTo(bgX + bgWidth, bgY, bgX + bgWidth, bgY + height, r);
  ctx.arcTo(bgX + bgWidth, bgY + height, bgX, bgY + height, r);
  ctx.arcTo(bgX, bgY + height, bgX, bgY, r);
  ctx.arcTo(bgX, bgY, bgX + bgWidth, bgY, r);
  ctx.closePath();
  ctx.fill();

  drawText(x, bgY + height / 2, text, "#fff", 12);
};

// 将各种格式的建筑标识归一化为 "列_行" 坐标
const normalizeBuildingCoord = (value) => {
  if (value === null || value === undefined) return "";
  if (Array.isArray(value)) {
    if (value.length >= 2) {
      return normalizeBuildingCoord(`${value[0]}_${value[1]}`);
    }
    return value.length > 0 ? normalizeBuildingCoord(value[0]) : "";
  }
  if (typeof value === "object") {
    if (value.x !== undefined && value.y !== undefined) {
      return normalizeBuildingCoord(`${value.x}_${value.y}`);
    }
    if (value.col !== undefined && value.row !== undefined) {
      return normalizeBuildingCoord(`${value.col}_${value.row}`);
    }
    const keys = [
      "id",
      "buildingId",
      "bid",
      "key",
      "coord",
      "coords",
      "position",
    ];
    for (const key of keys) {
      if (value[key] !== undefined) return normalizeBuildingCoord(value[key]);
    }
    return "";
  }
  const str = String(value).trim();
  if (!str) return "";
  const numbers = str.match(/\d+/g);
  if (numbers && numbers.length >= 2) {
    return `${Number.parseInt(numbers[0], 10)}_${Number.parseInt(numbers[1], 10)}`;
  }
  return str;
};

// 准备地图绘制数据（静态点位 + 实时建筑 + 四圣祝福建筑集合）
const prepareMapData = () => {
  const buildingData = validData.value?.buildingData || {};
  const legionList = Object.values(validData.value?.legionInfo || {});

  // 实时建筑按规范坐标建索引，兼容 buildingData 键与建筑 id 不一致的情况
  const realtimeNodeByCoord = new Map();
  Object.entries(buildingData).forEach(([key, building]) => {
    if (!building || typeof building !== "object") return;
    const coordId = normalizeBuildingCoord(building.id ?? key);
    if (coordId && coordId.includes("_")) {
      realtimeNodeByCoord.set(coordId, building);
    }
  });

  // 静态地图点位 + 实时新增建筑（如四圣祝福建筑）合并为待绘制节点
  const nodeMap = new Map();
  roadPointList.forEach((item) => {
    const coordId = normalizeBuildingCoord(item.id);
    if (!coordId) return;
    nodeMap.set(coordId, { id: coordId, type: item.type });
  });
  realtimeNodeByCoord.forEach((building, coordId) => {
    if (!nodeMap.has(coordId)) {
      nodeMap.set(coordId, { id: coordId, type: building.type });
    }
  });

  // 建筑标识别名表：兼容多种建筑 ID 格式，统一解析为规范坐标
  const buildingAliasMap = new Map();
  const registerBuildingAlias = (alias, coordId) => {
    if (alias === null || alias === undefined || alias === "") return;
    const key = String(alias).trim();
    if (!key) return;
    if (!buildingAliasMap.has(key)) buildingAliasMap.set(key, coordId);
    const digitsKey = key.replace(/\D/g, "");
    if (digitsKey && !buildingAliasMap.has(digitsKey)) {
      buildingAliasMap.set(digitsKey, coordId);
    }
  };
  nodeMap.forEach((_, coordId) => {
    registerBuildingAlias(coordId, coordId);
    registerBuildingAlias(coordId.replace("_", ""), coordId);
  });
  Object.entries(buildingData).forEach(([key, building]) => {
    const coordId = normalizeBuildingCoord(building?.id ?? key);
    if (!coordId || !nodeMap.has(coordId)) return;
    registerBuildingAlias(key, coordId);
    registerBuildingAlias(building?.id, coordId);
  });

  const resolveBuildingId = (value) => {
    if (value === null || value === undefined) return "";

    // 收集所有可能的建筑标识形态（字符串、数组 [x, y]、对象 { id / x, y / col, row }）
    const candidates = [];
    const collect = (val) => {
      if (val === null || val === undefined) return;
      if (Array.isArray(val)) {
        if (val.length >= 2 && val[0] !== null && val[1] !== null) {
          candidates.push(`${val[0]}_${val[1]}`);
        }
        val.forEach(collect);
        return;
      }
      if (typeof val === "object") {
        if (val.x !== undefined && val.y !== undefined) {
          candidates.push(`${val.x}_${val.y}`);
        }
        if (val.col !== undefined && val.row !== undefined) {
          candidates.push(`${val.col}_${val.row}`);
        }
        const keys = [
          "id",
          "buildingId",
          "bid",
          "key",
          "coord",
          "coords",
          "position",
        ];
        keys.forEach((key) => {
          if (val[key] !== undefined) collect(val[key]);
        });
        return;
      }
      candidates.push(String(val).trim());
    };
    collect(value);

    for (const candidate of candidates) {
      if (!candidate) continue;
      if (buildingAliasMap.has(candidate)) {
        return buildingAliasMap.get(candidate);
      }
      if (nodeMap.has(candidate)) return candidate;

      const numbers = candidate.match(/\d+/g) || [];
      if (numbers.length >= 2) {
        // 遍历相邻数字对，兼容带前缀或后缀的 ID 格式
        for (let i = 0; i < numbers.length - 1; i++) {
          const pairKey = `${Number.parseInt(numbers[i], 10)}_${Number.parseInt(numbers[i + 1], 10)}`;
          if (nodeMap.has(pairKey)) return pairKey;
        }
        const normalized = `${Number.parseInt(numbers[0], 10)}_${Number.parseInt(numbers[1], 10)}`;
        if (buildingAliasMap.has(normalized)) {
          return buildingAliasMap.get(normalized);
        }
      }

      const digits = candidate.replace(/\D/g, "");
      if (digits && buildingAliasMap.has(digits)) {
        return buildingAliasMap.get(digits);
      }
    }

    return "";
  };

  // 四圣祝福建筑 ID 集合（来自各俱乐部的 blessingIdList 等祝福字段）
  const blessingBuildingIds = new Set();
  const addBlessingCandidate = (value) => {
    const resolved = resolveBuildingId(value);
    if (resolved) blessingBuildingIds.add(resolved);
  };
  legionList.forEach((legion) => {
    Object.entries(legion || {}).forEach(([key, value]) => {
      if (!/bless/i.test(key)) return;
      if (key === "blessingCount" || key === "blessingScore") return;
      if (Array.isArray(value)) {
        value.forEach(addBlessingCandidate);
      } else if (value && typeof value === "object") {
        Object.entries(value).forEach(([subKey, subValue]) => {
          addBlessingCandidate(subKey);
          addBlessingCandidate(subValue);
        });
      } else {
        addBlessingCandidate(value);
      }
    });
  });

  // 兜底：若实时建筑数据自身带有祝福标记字段，也视为四圣祝福建筑
  realtimeNodeByCoord.forEach((building, coordId) => {
    const hasBlessingFlag = Object.entries(building).some(([key, value]) => {
      if (!/bless/i.test(key)) return false;
      if (value === null || value === undefined || value === false) {
        return false;
      }
      if (value === 0 || value === "") return false;
      if (Array.isArray(value)) return value.length > 0;
      return true;
    });
    if (hasBlessingFlag) blessingBuildingIds.add(coordId);
  });

  const nodesToDraw = [...nodeMap.values()].map((base) => {
    const realTimeNode = realtimeNodeByCoord.get(base.id);
    return {
      id: base.id,
      type: realTimeNode?.type ?? base.type,
      belongsLegionId: realTimeNode ? realTimeNode.belongsLegionId : -1,
      hP: realTimeNode ? realTimeNode.hP : 0,
      maxHP: realTimeNode ? realTimeNode.maxHP : 0,
      point: realTimeNode ? realTimeNode.point : 0,
    };
  });

  return { nodesToDraw, blessingBuildingIds, legionList };
};

// 绘制地图内容
const drawCanvasContent = () => {
  if (!ctx) return;

  // 清空画布
  ctx.clearRect(0, 0, ctx.canvas.width / dpr, ctx.canvas.height / dpr);

  // 平移画布，使地图在画布中居中并尽量填满可用空间
  ctx.save();
  ctx.translate(mapOffsetX, mapOffsetY);

  const { nodesToDraw, blessingBuildingIds, legionList } = prepareMapData();

  const drawnNodeIds = new Set();

  nodesToDraw.forEach((node) => {
    const [colStr, rowStr] = node.id.split("_");
    const col = Number.parseInt(colStr);
    const row = Number.parseInt(rowStr);

    if (!Number.isNaN(+col) && !Number.isNaN(+row)) {
      const x = col * (hexWidth * 0.75) + hexSize + gap * col;
      const y =
        row * hexHeight + (col % 2 === 1 ? hexHeight / 2 : 0) + gap * row;

      // 决定背景色：始终使用类型颜色，不依赖归属情况
      let bgColor = typeBg(node.type);

      // 核心周围特殊处理
      const coreSurroundingPoints = [
        "19_16",
        "19_17",
        "20_16",
        "20_18",
        "21_16",
        "21_17",
      ];
      if (coreSurroundingPoints.includes(node.id)) {
        bgColor = "#cccccc";
      }

      // 核心始终显示黑色 (根据类型6判断，不依赖归属)
      if (node.type === 6) {
        bgColor = "#000000";
      }

      // 四圣祝福建筑使用金色底
      const isBlessingBuilding = blessingBuildingIds.has(node.id);
      if (isBlessingBuilding) {
        bgColor = "#f0a020";
      }

      drawHexagon(x, y, bgColor, node.type);
      drawnNodeIds.add(node.id);

      // 四圣祝福建筑中间显示“圣”；其余只保留本/城/核，不再显示大/中/小
      if (isBlessingBuilding) {
        drawText(x, y, "圣", "#fff", 12);
      } else if ([4, 5, 6].includes(node.type)) {
        drawText(x, y, typeLabel(node.type), "#fff", 12);
      }
    }
  });

  // 绘制俱乐部名称 (独立逻辑)
  const clubStrongholdIds = new Set();
  if (validData.value && validData.value.legionInfo) {
    const friendFoeMap = getFriendFoeMap();
    legionList.forEach((legion) => {
      // 必须有大本营坐标
      if (legion.strongholdId) {
        const coordId = normalizeBuildingCoord(legion.strongholdId);
        const [colStr, rowStr] = coordId.split("_");
        const col = Number.parseInt(colStr);
        const row = Number.parseInt(rowStr);

        if (!Number.isNaN(+col) && !Number.isNaN(+row)) {
          const x = col * (hexWidth * 0.75) + hexSize + gap * col;
          const y =
            row * hexHeight + (col % 2 === 1 ? hexHeight / 2 : 0) + gap * row;

          // 格式：【区服】名称，使用 legionInfo 中的 legionID
          const sidStr = `【${legion.serverId}】`;
          const nameStr = `${sidStr}${legion.name}`;

          // 按敌友标记着色：结盟绿色、敌对红色、未标记灰色
          const friendFoe = getLegionFriendFoe(legion, friendFoeMap);

          drawLabelAbove(x, y, nameStr, getFriendFoeColor(friendFoe));
          clubStrongholdIds.add(coordId);
        }
      }
    });
  }

  // 四圣祝福建筑上方文字标记（样式与俱乐部标记一致）
  blessingBuildingIds.forEach((coordId) => {
    if (!drawnNodeIds.has(coordId)) return;
    const [colStr, rowStr] = coordId.split("_");
    const col = Number.parseInt(colStr);
    const row = Number.parseInt(rowStr);
    if (Number.isNaN(col) || Number.isNaN(row)) return;

    const x = col * (hexWidth * 0.75) + hexSize + gap * col;
    const y = row * hexHeight + (col % 2 === 1 ? hexHeight / 2 : 0) + gap * row;
    // 若与大本营俱乐部标记重叠，则向上错开一层
    const offsetY = clubStrongholdIds.has(coordId) ? 28 : 0;
    drawLabelAbove(x, y - offsetY, "四圣祝福", "#f0a020");
  });

  ctx.restore();
};

// 计算指定六边形尺寸下地图实际内容的边界（与绘制坐标公式保持一致）
const getMapBounds = (size) => {
  const hH = Math.sqrt(3) * size;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  roadPointList.forEach((item) => {
    const [colStr, rowStr] = String(item.id).split("_");
    const col = Number.parseInt(colStr, 10);
    const row = Number.parseInt(rowStr, 10);
    if (Number.isNaN(col) || Number.isNaN(row)) return;
    const x = col * (1.5 * size + gap) + size;
    const y = row * (hH + gap) + (col % 2 === 1 ? hH / 2 : 0);
    minX = Math.min(minX, x - size);
    maxX = Math.max(maxX, x + size);
    minY = Math.min(minY, y - hH / 2);
    maxY = Math.max(maxY, y + hH / 2);
  });
  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
};

let labelMeasureCtx = null;
const measureLabelWidth = (text) => {
  if (!labelMeasureCtx) {
    const measureCanvas = document.createElement("canvas");
    labelMeasureCtx = measureCanvas.getContext("2d");
  }
  if (!labelMeasureCtx) return text.length * 12;
  labelMeasureCtx.font = "bold 12px Microsoft Yahei";
  return labelMeasureCtx.measureText(text).width;
};

// 收集当前数据下所有需要绘制的建筑上方标签
const getLabelDescriptors = () => {
  const labels = [];
  const { blessingBuildingIds, legionList } = prepareMapData();
  const strongholdCoords = new Set();

  legionList.forEach((legion) => {
    if (!legion?.strongholdId) return;
    const coordId = normalizeBuildingCoord(legion.strongholdId);
    if (!coordId.includes("_")) return;
    const text = `【${legion.serverId}】${legion.name}`;
    labels.push({ coordId, width: measureLabelWidth(text), stackOffset: 0 });
    strongholdCoords.add(coordId);
  });

  const blessingTextWidth = measureLabelWidth("四圣祝福");
  blessingBuildingIds.forEach((coordId) => {
    if (!coordId.includes("_")) return;
    labels.push({
      coordId,
      width: blessingTextWidth,
      stackOffset: strongholdCoords.has(coordId) ? 28 : 0,
    });
  });

  return labels;
};

// 计算实际内容边界（六边形 + 建筑上方文字标签），避免四周留下无意义空白
const getContentBounds = (size, labels) => {
  const hH = Math.sqrt(3) * size;
  const hexBounds = getMapBounds(size);
  let { minX, maxX, minY, maxY } = hexBounds;

  labels.forEach(({ coordId, width, stackOffset }) => {
    const [colStr, rowStr] = coordId.split("_");
    const col = Number.parseInt(colStr, 10);
    const row = Number.parseInt(rowStr, 10);
    if (Number.isNaN(col) || Number.isNaN(row)) return;
    const x = col * (1.5 * size + gap) + size;
    const y = row * (hH + gap) + (col % 2 === 1 ? hH / 2 : 0);
    const halfW = width / 2 + 5; // 标签左右内边距 padding/2 = 5
    minX = Math.min(minX, x - halfW);
    maxX = Math.max(maxX, x + halfW);
    const labelTop = y - hH / 2 - 26 - stackOffset; // 标签高 24 + 与方块间距 2
    minY = Math.min(minY, labelTop);
  });

  return { minX, maxX, minY, maxY, width: maxX - minX, height: maxY - minY };
};

const resizeAndRedraw = () => {
  if (!legionWarMapDom.value) return;
  const canvas = legionWarMapDom.value;
  const container = canvas.parentElement;

  // 移除之前添加的 style 尺寸设置
  canvas.style.width = "100%";
  canvas.style.height = "100%";

  const w = container.clientWidth;
  const h = container.clientHeight;

  // 设置 Canvas 物理像素大小
  canvas.width = w * dpr;
  canvas.height = h * dpr;

  // 按实际内容（六边形 + 文字标签）计算边界，只保留 4px 外边距
  const padding = 4;
  const availableW = Math.max(0, w - padding * 2);
  const availableH = Math.max(0, h - padding * 2);
  const labels = getLabelDescriptors();

  // 地图内容尺寸与 hexSize 呈线性关系，二分查找能完整放入可用空间的最大尺寸
  let low = 2;
  let high = 60;
  for (let i = 0; i < 24; i++) {
    const mid = (low + high) / 2;
    const bounds = getContentBounds(mid, labels);
    if (bounds.width <= availableW && bounds.height <= availableH) {
      low = mid;
    } else {
      high = mid;
    }
  }
  hexSize = low;

  // 更新依赖变量
  hexWidth = 2 * hexSize;
  hexHeight = Math.sqrt(3) * hexSize;

  // 按真实内容居中放置，去掉四边多余空白
  const contentBounds = getContentBounds(hexSize, labels);
  mapOffsetX =
    padding + (availableW - contentBounds.width) / 2 - contentBounds.minX;
  mapOffsetY =
    padding + (availableH - contentBounds.height) / 2 - contentBounds.minY;
  const mapBounds = getMapBounds(hexSize);
  mapContentBottom = mapOffsetY + mapBounds.maxY;

  if (ctx) {
    ctx.scale(dpr, dpr);
    drawCanvasContent();
  }
};

const toggleBattlefieldEntry = async () => {
  if (isEntireBattlefield.value) {
    legionWarStore.disconnect(true); // 强制断开
  } else {
    try {
      await legionWarStore.connect();
    } catch (error) {
      message.error(error.message);
    }
  }
};

const refreshData = () => {
  try {
    legionWarStore.refreshData();
    message.success("已发送刷新请求");
  } catch (error) {
    message.warning(error.message);
  }
};

const initializeCanvas = async () => {
  await nextTick();
  const canvas = legionWarMapDom.value;
  if (!canvas) return false;

  const context = canvas.getContext("2d");
  if (!context) return false;
  ctx = context;

  if (!resizeHandler) {
    resizeHandler = () => resizeAndRedraw();
    window.addEventListener("resize", resizeHandler);
  }

  resizeAndRedraw();
  return true;
};

// 生命周期钩子
onMounted(async () => {
  await initializeCanvas();

  try {
    legionWarStore.connect().catch((e) => {
      console.error("Auto connect failed", e);
    });
  } catch (e) {}
});

watch(isAccessible, async (accessible) => {
  if (accessible) {
    await initializeCanvas();
  }
});

onUnmounted(() => {
  if (resizeHandler) {
    window.removeEventListener("resize", resizeHandler);
    resizeHandler = null;
  }
  legionWarStore.disconnect();
});
</script>

<style scoped lang="scss">
.legion-war-map-container {
  padding: 8px;

  .legion-war-map-card {
    background: #fff;
    border-radius: 8px;
    box-shadow:
      0 1px 2px -2px rgba(0, 0, 0, 0.08),
      0 3px 6px 0 rgba(0, 0, 0, 0.06),
      0 5px 12px 4px rgba(0, 0, 0, 0.04);

    .access-denied-container {
      display: flex;
      justify-content: center;
      align-items: center;
      height: 600px; /* 给个固定高度或者 min-height */
      padding: 40px;
    }

    .access-denied-info {
      margin-top: 16px;
      text-align: left;
      color: #666;

      p {
        margin: 4px 0;
      }
    }

    .header-section {
      padding: 16px;
      display: flex;
      justify-content: space-between;
      align-items: center;
      border-bottom: 1px solid #eee;
      flex-wrap: wrap;
      gap: 12px;

      .header-left {
        display: flex;
        align-items: center;
        gap: 12px;

        .header-icon {
          width: 40px;
          height: 40px;
        }

        .header-title {
          h2 {
            margin: 0;
            font-size: 18px;
            color: #333;
          }
          p {
            margin: 4px 0 0;
            font-size: 12px;
            color: #999;
          }
        }
      }

      .stats-section {
        display: flex;
        gap: 16px;
        align-items: center;

        .stat-item {
          display: flex;
          align-items: center;
          gap: 8px;

          .stat-label {
            font-size: 13px;
            color: #666;
          }
        }
      }
    }

    .main-content-layout {
      position: relative;
      width: 100%;
      /* 放大方块后地图内容更高，保证地图完整可见 */
      height: 860px;
      display: flex;
      overflow: hidden;

      .map-container-wrapper {
        flex: 1;
        height: 100%;
        position: relative;
        background-color: #f5f5f5;
        overflow: hidden;

        .map-container {
          width: 100%;
          height: 100%;

          .mapCanvas {
            width: 100%;
            height: 100%;
            display: block;
          }
        }

        .empty-state-overlay {
          position: absolute;
          top: 0;
          left: 0;
          width: 100%;
          height: 100%;
          display: flex;
          justify-content: center;
          align-items: center;
          background-color: rgba(255, 255, 255, 0.8);
          z-index: 10;

          .empty-content {
            text-align: center;
            color: #999;

            p {
              margin-top: 12px;
            }
          }
        }
      }

      .side-info-panel {
        width: 300px;
        height: 100%;
        background: #fff;
        border-left: 1px solid #eee;
        display: flex;
        flex-direction: column;
        z-index: 20;
        box-shadow: -2px 0 8px rgba(0, 0, 0, 0.05);

        .panel-header {
          padding: 12px 16px;
          border-bottom: 1px solid #eee;
          background: #f9f9f9;

          h3 {
            margin: 0;
            font-size: 16px;
            color: #333;
          }
        }

        .legion-list {
          flex: 1;
          min-height: 0;
          overflow-y: auto;
          padding: 8px;
          display: flex;
          flex-direction: column;

          .legion-item {
            display: flex;
            align-items: center;
            padding: 2px 4px; /* 进一步减小内边距 */
            margin-bottom: 2px; /* 进一步减小外边距 */
            background: #f8f9fa;
            border-radius: 4px;
            border-left: 4px solid transparent;
            transition: all 0.2s;
            flex: 1 1 32px;
            min-height: 32px;
            max-height: 56px;

            &:hover {
              background: #f0f0f0;
              transform: translateX(2px);
            }

            .rank-badge {
              width: 18px;
              height: 18px;
              background: #e0e0e0;
              color: #666;
              border-radius: 50%;
              display: flex;
              align-items: center;
              justify-content: center;
              font-size: 10px;
              font-weight: bold;
              margin-right: 6px;
              flex-shrink: 0;
            }

            .legion-info {
              flex: 1;
              overflow: hidden;
              display: flex; /* 改为 flex 布局 */
              align-items: center; /* 垂直居中 */
              justify-content: space-between; /* 两端对齐 */

              .legion-name {
                font-size: 13px; /* 缩小字体 */
                color: #333;
                font-weight: 500;
                white-space: nowrap;
                overflow: hidden;
                text-overflow: ellipsis;
                margin-bottom: 0; /* 移除底部边距 */
                margin-right: 8px; /* 添加右侧间距 */
                flex: 1; /* 占据剩余空间 */

                .legion-id {
                  color: #999;
                  font-size: 11px;
                  margin-right: 4px;
                  font-weight: normal;
                }
              }

              .legion-stats {
                display: flex;
                align-items: center;
                gap: 4px;
                font-size: 11px;
                flex-shrink: 0; /* 防止被压缩 */

                .stat-red {
                  color: #d03050;
                  background: rgba(208, 48, 80, 0.1);
                  padding: 1px 4px; /* 减小内边距 */
                  border-radius: 3px;
                }
              }
            }
          }

          .alliance-group {
            display: flex;
            flex-direction: column;
            flex: 0 0 auto;
            margin-bottom: 4px; /* 进一步减小分组间距 */

            &:last-child {
              margin-bottom: 0;
            }

            .group-header {
              display: flex;
              align-items: center;
              flex-shrink: 0;
              padding: 2px 4px; /* 进一步减小标题内边距 */
              margin-bottom: 2px;

              .group-name {
                font-weight: bold;
                font-size: 13px; /* 缩小字体 */
                color: #333;
                margin-right: 6px;
              }

              .group-count {
                font-size: 11px;
                color: #999;
              }
            }
          }
        }
      }
    }
  }
}

// 响应式调整
@media (max-width: 768px) {
  .header-section {
    flex-direction: column;
    align-items: flex-start;

    .stats-section {
      width: 100%;
      justify-content: space-between;
    }
  }

  /* 移动端同样保持完整地图高度，避免 400px 压缩导致底部被裁切 */
  .map-container-wrapper {
    height: 100% !important;
  }
}
</style>
