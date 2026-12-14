import { count } from 'drizzle-orm';
import type { DatabaseContext } from './database.js';
import {
  buildings,
  campuses,
  carbonFactors,
  energyReadings,
  equipmentEvents,
  knowledgeChunks,
  knowledgeDocs,
  meters,
  userBuildingGrants,
  users,
  weatherDaily,
} from './schema.js';

function daysInRange(year: number, month: number, days: number): string[] {
  const result: string[] = [];
  const mm = String(month).padStart(2, '0');
  for (let d = 1; d <= days; d++) {
    result.push(`${year}-${mm}-${String(d).padStart(2, '0')}`);
  }
  return result;
}

export function seedCampusDatabase(ctx: DatabaseContext): { seeded: boolean } {
  const [{ total }] = ctx.db.select({ total: count() }).from(campuses).all();
  if (total > 0) return { seeded: false };

  ctx.sqlite.transaction(() => {
    ctx.db
      .insert(campuses)
      .values({
        id: 'campus_sh_lingang',
        code: 'SH-LINGANG',
        name: '施耐德上海临港智慧园区',
        city: '上海',
        gridRegion: 'east_china',
        timezone: 'Asia/Shanghai',
      })
      .run();

    ctx.db
      .insert(buildings)
      .values([
        {
          id: 'bld_a',
          campusId: 'campus_sh_lingang',
          code: 'A-BLD',
          name: 'A楼研发中心',
          aliasesJson: JSON.stringify(['A楼', '研发A楼', 'Building A', 'A栋']),
          floorAreaSqm: 18000,
          usageType: 'rd_office',
          status: 'active',
        },
        {
          id: 'bld_b',
          campusId: 'campus_sh_lingang',
          code: 'B-BLD',
          name: 'B楼智能制造车间',
          aliasesJson: JSON.stringify(['B楼', '制造B楼', 'Building B', 'B栋']),
          floorAreaSqm: 24000,
          usageType: 'manufacturing',
          status: 'active',
        },
        {
          id: 'bld_c',
          campusId: 'campus_sh_lingang',
          code: 'C-BLD',
          name: 'C楼综合办公楼',
          aliasesJson: JSON.stringify(['C楼', '办公C楼', 'Building C', 'C栋']),
          floorAreaSqm: 12000,
          usageType: 'office',
          status: 'active',
        },
      ])
      .run();

    ctx.db
      .insert(meters)
      .values([
        {
          id: 'mtr_a_hvac',
          buildingId: 'bld_a',
          code: 'A-ELEC-HVAC',
          name: 'A楼暖通空调分项电表',
          energyType: 'electricity',
          unit: 'kWh',
          subSystem: 'hvac',
        },
        {
          id: 'mtr_a_light',
          buildingId: 'bld_a',
          code: 'A-ELEC-LIGHT',
          name: 'A楼照明分项电表',
          energyType: 'electricity',
          unit: 'kWh',
          subSystem: 'lighting',
        },
        {
          id: 'mtr_a_plug',
          buildingId: 'bld_a',
          code: 'A-ELEC-PLUG',
          name: 'A楼实验室与插座分项电表',
          energyType: 'electricity',
          unit: 'kWh',
          subSystem: 'plug',
        },
        {
          id: 'mtr_a_gas',
          buildingId: 'bld_a',
          code: 'A-GAS-MAIN',
          name: 'A楼天然气总表',
          energyType: 'gas',
          unit: 'm3',
          subSystem: 'main',
        },
        {
          id: 'mtr_a_water',
          buildingId: 'bld_a',
          code: 'A-WATER-MAIN',
          name: 'A楼自来水总表',
          energyType: 'water',
          unit: 'm3',
          subSystem: 'main',
        },
        {
          id: 'mtr_b_main',
          buildingId: 'bld_b',
          code: 'B-ELEC-MAIN',
          name: 'B楼生产总电表',
          energyType: 'electricity',
          unit: 'kWh',
          subSystem: 'main',
        },
        {
          id: 'mtr_c_main',
          buildingId: 'bld_c',
          code: 'C-ELEC-MAIN',
          name: 'C楼办公总电表',
          energyType: 'electricity',
          unit: 'kWh',
          subSystem: 'main',
        },
      ])
      .run();

    const octDays = daysInRange(2026, 10, 31);
    const novDays = daysInRange(2026, 11, 30);

    const readingRows: Array<typeof energyReadings.$inferInsert> = [];
    const weatherRows: Array<typeof weatherDaily.$inferInsert> = [];

    // Baseline month: 2026-10 (31 days)
    for (let i = 0; i < octDays.length; i++) {
      const date = octDays[i]!;
      const weekend = i % 7 === 5 || i % 7 === 6;
      const hvac = weekend ? 1450 : 2100 + (i % 4) * 35;
      const light = weekend ? 420 : 880 + (i % 3) * 15;
      const plug = weekend ? 580 : 1220 + (i % 5) * 20;

      readingRows.push(
        {
          id: `rd_a_hvac_${date}`,
          meterId: 'mtr_a_hvac',
          buildingId: 'bld_a',
          energyType: 'electricity',
          readingDate: date,
          value: hvac,
          peakKw: Number((hvac / 11.5).toFixed(1)),
          unit: 'kWh',
        },
        {
          id: `rd_a_light_${date}`,
          meterId: 'mtr_a_light',
          buildingId: 'bld_a',
          energyType: 'electricity',
          readingDate: date,
          value: light,
          peakKw: Number((light / 10).toFixed(1)),
          unit: 'kWh',
        },
        {
          id: `rd_a_plug_${date}`,
          meterId: 'mtr_a_plug',
          buildingId: 'bld_a',
          energyType: 'electricity',
          readingDate: date,
          value: plug,
          peakKw: Number((plug / 11).toFixed(1)),
          unit: 'kWh',
        },
        {
          id: `rd_a_gas_${date}`,
          meterId: 'mtr_a_gas',
          buildingId: 'bld_a',
          energyType: 'gas',
          readingDate: date,
          value: weekend ? 90 : 165,
          peakKw: null,
          unit: 'm3',
        },
        {
          id: `rd_a_water_${date}`,
          meterId: 'mtr_a_water',
          buildingId: 'bld_a',
          energyType: 'water',
          readingDate: date,
          value: weekend ? 48 : 112,
          peakKw: null,
          unit: 'm3',
        },
        {
          id: `rd_b_main_${date}`,
          meterId: 'mtr_b_main',
          buildingId: 'bld_b',
          energyType: 'electricity',
          readingDate: date,
          value: weekend ? 5400 : 8600,
          peakKw: 520,
          unit: 'kWh',
        },
        {
          id: `rd_c_main_${date}`,
          meterId: 'mtr_c_main',
          buildingId: 'bld_c',
          energyType: 'electricity',
          readingDate: date,
          value: weekend ? 1100 : 2500,
          peakKw: 210,
          unit: 'kWh',
        },
      );

      weatherRows.push({
        id: `wx_${date}`,
        campusId: 'campus_sh_lingang',
        date,
        avgTempC: 19.5 - (i * 0.08),
        maxTempC: 23.0 - (i * 0.08),
        coolingDegreeDays: 0,
        condition: i % 5 === 0 ? '多云' : '晴',
      });
    }

    // Current month: 2026-11 (30 days) — Building A shows clear HVAC COP degradation + 5-day spike (Nov 12-16)
    for (let i = 0; i < novDays.length; i++) {
      const date = novDays[i]!;
      const dayNum = i + 1;
      const weekend = i % 7 === 5 || i % 7 === 6;
      const isSpikeWindow = dayNum >= 12 && dayNum <= 16;

      let hvac = weekend ? 1680 : 2480 + (i % 4) * 30;
      let light = weekend ? 430 : 900 + (i % 3) * 15;
      let plug = weekend ? 600 : 1260 + (i % 5) * 20;

      if (isSpikeWindow) {
        // Continuous R&D overtime + Chiller CH-A-02 condenser fouling (no weekend drop)
        hvac = 2480 + 2200 + (i % 3) * 40;
        plug = 1260 + 950 + (i % 3) * 25;
        light = 900 + 280;
      }

      readingRows.push(
        {
          id: `rd_a_hvac_${date}`,
          meterId: 'mtr_a_hvac',
          buildingId: 'bld_a',
          energyType: 'electricity',
          readingDate: date,
          value: hvac,
          peakKw: Number((hvac / 10.5).toFixed(1)),
          unit: 'kWh',
        },
        {
          id: `rd_a_light_${date}`,
          meterId: 'mtr_a_light',
          buildingId: 'bld_a',
          energyType: 'electricity',
          readingDate: date,
          value: light,
          peakKw: Number((light / 10).toFixed(1)),
          unit: 'kWh',
        },
        {
          id: `rd_a_plug_${date}`,
          meterId: 'mtr_a_plug',
          buildingId: 'bld_a',
          energyType: 'electricity',
          readingDate: date,
          value: plug,
          peakKw: Number((plug / 10.5).toFixed(1)),
          unit: 'kWh',
        },
        {
          id: `rd_a_gas_${date}`,
          meterId: 'mtr_a_gas',
          buildingId: 'bld_a',
          energyType: 'gas',
          readingDate: date,
          value: weekend ? 105 : 190,
          peakKw: null,
          unit: 'm3',
        },
        {
          id: `rd_a_water_${date}`,
          meterId: 'mtr_a_water',
          buildingId: 'bld_a',
          energyType: 'water',
          readingDate: date,
          value: weekend ? 50 : 116,
          peakKw: null,
          unit: 'm3',
        },
        {
          id: `rd_b_main_${date}`,
          meterId: 'mtr_b_main',
          buildingId: 'bld_b',
          energyType: 'electricity',
          readingDate: date,
          value: weekend ? 5350 : 8550,
          peakKw: 515,
          unit: 'kWh',
        },
        {
          id: `rd_c_main_${date}`,
          meterId: 'mtr_c_main',
          buildingId: 'bld_c',
          energyType: 'electricity',
          readingDate: date,
          value: weekend ? 1080 : 2460,
          peakKw: 205,
          unit: 'kWh',
        },
      );

      weatherRows.push({
        id: `wx_${date}`,
        campusId: 'campus_sh_lingang',
        date,
        avgTempC: Number((15.2 - i * 0.06).toFixed(1)),
        maxTempC: Number((18.5 - i * 0.06).toFixed(1)),
        coolingDegreeDays: 0,
        condition: isSpikeWindow ? '阴转多云' : '晴',
      });
    }

    ctx.db.insert(energyReadings).values(readingRows).run();
    ctx.db.insert(weatherDaily).values(weatherRows).run();

    ctx.db
      .insert(equipmentEvents)
      .values([
        {
          id: 'evt_a_chiller_02',
          buildingId: 'bld_a',
          equipmentCode: 'CH-A-02',
          equipmentName: 'A楼2号离心式冷水机组',
          systemType: 'hvac',
          eventType: 'fault',
          severity: 'high',
          startedAt: '2026-11-11T09:15:00+08:00',
          endedAt: '2026-11-17T16:30:00+08:00',
          summary:
            '冷凝器结垢导致端差升高至 4.8°C，机组 COP 从 5.4 下降至 3.6，冷水机组单位冷量电耗显著上升。',
        },
        {
          id: 'evt_a_lab_overtime',
          buildingId: 'bld_a',
          equipmentCode: 'LAB-A-3F',
          equipmentName: 'A楼三层研发测试实验室',
          systemType: 'plug',
          eventType: 'overtime',
          severity: 'medium',
          startedAt: '2026-11-13T18:00:00+08:00',
          endedAt: '2026-11-15T23:00:00+08:00',
          summary: '新产品老化测试连续加班运行，夜间实验室负载及配套通风保持高负荷。',
        },
        {
          id: 'evt_b_maint_01',
          buildingId: 'bld_b',
          equipmentCode: 'COMP-B-01',
          equipmentName: 'B楼空压机站1号机',
          systemType: 'compressed_air',
          eventType: 'maintenance',
          severity: 'low',
          startedAt: '2026-11-08T10:00:00+08:00',
          endedAt: '2026-11-08T14:00:00+08:00',
          summary: '例行滤芯更换与压差校准，未造成异常用能波动。',
        },
      ])
      .run();

    ctx.db
      .insert(carbonFactors)
      .values([
        {
          id: 'cf_elec_ec',
          energyType: 'electricity',
          region: 'east_china',
          factorKgCo2ePerUnit: 0.5703,
          unit: 'kWh',
          scope: 'scope2',
          sourceName: '生态环境部/国家统计局华东区域电网基准排放因子（参考）',
          effectiveYear: 2026,
          version: '2026.1',
        },
        {
          id: 'cf_gas_ec',
          energyType: 'gas',
          region: 'east_china',
          factorKgCo2ePerUnit: 2.1622,
          unit: 'm3',
          scope: 'scope1',
          sourceName: 'GB/T 32151 固定燃烧天然气缺省排放因子（参考）',
          effectiveYear: 2026,
          version: '2026.1',
        },
      ])
      .run();

    const docs: Array<typeof knowledgeDocs.$inferInsert> = [
      {
        id: 'doc_hvac_001',
        docCode: 'DOC-HVAC-001',
        title: '离心式冷水机组 COP 衰减与冷凝器结垢排查手册',
        category: 'hvac_manual',
        campusId: 'campus_sh_lingang',
        buildingId: null,
        version: 'v2.1',
        updatedAt: '2026-09-01T00:00:00Z',
      },
      {
        id: 'doc_ems_002',
        docCode: 'DOC-EMS-002',
        title: '园区能耗异常分级响应与归因核查规范',
        category: 'ems_policy',
        campusId: 'campus_sh_lingang',
        buildingId: null,
        version: 'v1.4',
        updatedAt: '2026-08-15T00:00:00Z',
      },
      {
        id: 'doc_carb_003',
        docCode: 'DOC-CARB-003',
        title: '园区范围一与范围二碳排放核算口径说明',
        category: 'carbon_standard',
        campusId: 'campus_sh_lingang',
        buildingId: null,
        version: 'v2026.1',
        updatedAt: '2026-01-10T00:00:00Z',
      },
      {
        id: 'doc_bld_b_004',
        docCode: 'DOC-BLD-B-004',
        title: 'B楼洁净车间配电安全操作规程',
        category: 'meter_spec',
        campusId: 'campus_sh_lingang',
        buildingId: 'bld_b',
        version: 'v1.0',
        updatedAt: '2026-07-20T00:00:00Z',
      },
    ];
    ctx.db.insert(knowledgeDocs).values(docs).run();

    const chunks: Array<typeof knowledgeChunks.$inferInsert> = [
      {
        id: 'chk_hvac_1',
        docId: 'doc_hvac_001',
        chunkIndex: 0,
        sectionTitle: '1. 冷凝器结垢与 COP 衰减识别阈值',
        content:
          '当离心式冷水机组（如 CH-A-02）冷凝器端差超过 3.5°C 或机组运行 COP 较额定值下降超过 20% 时，应立即触发节能检修工单。冷凝器结垢会直接导致压缩机排气压力上升，相同冷负荷下暖通空调电耗增加 25%-45%。',
        keywords: '冷水机组 COP 冷凝器 结垢 端差 暖通 HVAC 电耗上升 CH-A-02',
      },
      {
        id: 'chk_hvac_2',
        docId: 'doc_hvac_001',
        chunkIndex: 1,
        sectionTitle: '2. 现场处置与清洗步骤',
        content:
          '确认端差异常后，优先切换备用冷机并安排在线化学清洗或物理通炮，清洗后需连续监测 72 小时冷机电流与冷冻水供回水温差，验证 COP 恢复至 5.0 以上。',
        keywords: '清洗 备用冷机 温差 恢复 COP',
      },
      {
        id: 'chk_ems_1',
        docId: 'doc_ems_002',
        chunkIndex: 0,
        sectionTitle: '1. 能耗异常 Z-score 分级与归因原则',
        content:
          '日用电量偏离基准均值超过 2 个标准差（Z >= 2.0）判定为高优先级能耗异常。归因分析必须严格区分已观测事实（设备故障记录、加班工单、气象度日）与待核实推测，严禁在无气象度日支撑时将能耗上升归因于天气变化。',
        keywords: '能耗异常 Z-score 归因 事实 推测 气象',
      },
      {
        id: 'chk_carb_1',
        docId: 'doc_carb_003',
        chunkIndex: 0,
        sectionTitle: '1. 范围一与范围二排放因子及计算口径',
        content:
          '范围一（Scope 1）涵盖园区天然气固定燃烧排放，因子取 2.1622 kgCO2e/m3；范围二（Scope 2）涵盖外购电力间接排放，华东电网基准因子取 0.5703 kgCO2e/kWh。水耗计入水资源强度指标，不直接计入温室气体范围一/二排放。',
        keywords: '碳排放 范围一 范围二 华东电网 排放因子 天然气 电力',
      },
      {
        id: 'chk_bldb_1',
        docId: 'doc_bld_b_004',
        chunkIndex: 0,
        sectionTitle: '1. B楼洁净车间配电柜巡检要求',
        content:
          'B楼智能制造洁净车间低压配电柜仅限 B楼授权电气工程师及园区管理员访问与操作，严禁未授权人员读取车间工艺负荷明细或执行分闸。',
        keywords: 'B楼 洁净车间 配电 权限 电气',
      },
    ];
    ctx.db.insert(knowledgeChunks).values(chunks).run();

    const insertFts = ctx.sqlite.prepare(
      'INSERT INTO knowledge_chunks_fts (chunk_id, doc_id, section_title, content, keywords) VALUES (?, ?, ?, ?, ?)',
    );
    for (const c of chunks) {
      insertFts.run(c.id, c.docId, c.sectionTitle, c.content, c.keywords);
    }

    ctx.db
      .insert(users)
      .values([
        {
          id: 'u_admin',
          workbenchUserId: '1001',
          displayName: '张伟（园区总管理员）',
          role: 'campus_admin',
          isActive: true,
        },
        {
          id: 'u_eng_a',
          workbenchUserId: '1002',
          displayName: '李敏（A/C楼能源工程师）',
          role: 'energy_engineer',
          isActive: true,
        },
        {
          id: 'u_mgr_b',
          workbenchUserId: '1003',
          displayName: '王强（B楼车间经理）',
          role: 'building_manager',
          isActive: true,
        },
        {
          id: 'u_disabled',
          workbenchUserId: '1004',
          displayName: '已停用访客账号',
          role: 'viewer',
          isActive: false,
        },
      ])
      .run();

    ctx.db
      .insert(userBuildingGrants)
      .values([
        { id: 'gr_eng_a_a', userId: 'u_eng_a', buildingId: 'bld_a', permission: 'read' },
        { id: 'gr_eng_a_c', userId: 'u_eng_a', buildingId: 'bld_c', permission: 'read' },
        { id: 'gr_mgr_b_b', userId: 'u_mgr_b', buildingId: 'bld_b', permission: 'manage' },
      ])
      .run();
  })();

  return { seeded: true };
}
