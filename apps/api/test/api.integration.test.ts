import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createApiApp } from "../src/main.js";

describe("api integration", () => {
  let app: FastifyInstance;
  let token: string;

  beforeAll(async () => {
    app = await createApiApp();
    const response = await app.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        username: "admin",
        password: "Admin@123456"
      }
    });
    expect(response.statusCode).toBe(200);
    token = response.json<{ token: string }>().token;
  });

  afterAll(async () => {
    await app.close();
  });

  it("exposes health and authenticated profile endpoints", async () => {
    const health = await app.inject({ method: "GET", url: "/health" });
    expect(health.statusCode).toBe(200);
    expect(
      health.json<{
        plugins: string[];
        externalServices: { synologyNas: { accessScope: string } };
      }>().plugins
    ).toContain("inventory");
    expect(
      health.json<{ externalServices: { synologyNas: { accessScope: string } } }>().externalServices
        .synologyNas.accessScope
    ).toBe("campus_network_or_vpn");

    const profile = await app.inject({
      method: "GET",
      url: "/auth/profile",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(profile.statusCode).toBe(200);
    expect(profile.json<{ username: string }>().username).toBe("admin");
  });

  it("returns an aggregated dashboard snapshot", async () => {
    const dashboard = await app.inject({
      method: "GET",
      url: "/api/v1/dashboard",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(dashboard.statusCode).toBe(200);
    expect(
      dashboard.json<{
        projectCount: number;
        activeProjectCount: number;
        memberCount: number;
        annualProjects: Record<string, number>;
      }>()
    ).toEqual(
      expect.objectContaining({
        projectCount: expect.any(Number),
        activeProjectCount: expect.any(Number),
        memberCount: expect.any(Number),
        annualProjects: expect.any(Object)
      })
    );
  });

  it("returns物资类别及归还规则", async () => {
    const categories = await app.inject({
      method: "GET",
      url: "/api/v1/inventory/categories",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(categories.statusCode).toBe(200);
    expect(categories.json<Array<{ name: string; returnRequired: boolean }>>()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "耗材", returnRequired: false }),
        expect.objectContaining({ name: "器材", returnRequired: true })
      ])
    );
  });

  it("allows inventory administrators to create a category rule", async () => {
    const suffix = Date.now();
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/inventory/categories",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        code: `reagent-${suffix}`,
        name: `试剂${suffix}`,
        returnRequired: false,
        quantityMode: "quantity",
        serialRequired: false,
        dynamicSchema: { brand: "品牌", storage: "保存条件" }
      }
    });
    expect(created.statusCode).toBe(201);
    expect(created.json<{ name: string; dynamicSchema: Record<string, string> }>()).toEqual(
      expect.objectContaining({
        name: `试剂${suffix}`,
        dynamicSchema: { brand: "品牌", storage: "保存条件" }
      })
    );
  });

  it("allows inventory administrators to create a material and records initial stock", async () => {
    const suffix = Date.now();
    const created = await app.inject({
      method: "POST",
      url: "/api/v1/inventory/materials",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        name: `示波器探头${suffix}`,
        spec: "100MHz / 1x-10x",
        stock: 5,
        warnStock: 2,
        unit: "根",
        location: "B-02 测试仪器柜",
        categoryId: "category-equipment"
      }
    });
    expect(created.statusCode).toBe(201);
    const body = created.json<{
      id: string;
      name: string;
      stock: number;
      categoryId: string;
      returnRequired: boolean;
    }>();
    expect(body).toEqual(
      expect.objectContaining({
        name: `示波器探头${suffix}`,
        stock: 5,
        categoryId: "category-equipment",
        returnRequired: true
      })
    );

    const materials = await app.inject({
      method: "GET",
      url: "/api/v1/inventory/materials",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(materials.statusCode).toBe(200);
    expect(materials.json<Array<{ id: string }>>().some((item) => item.id === body.id)).toBe(true);
  });

  it("creates a user, updates role, and removes the user through HTTP contracts", async () => {
    const suffix = Date.now();
    const created = await app.inject({
      method: "POST",
      url: "/auth/register",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        username: `api${suffix}`,
        password: "Student@123456",
        identityType: "student_no",
        identityNo: `A${suffix}`,
        displayName: `接口测试${suffix}`,
        role: "student"
      }
    });
    expect(created.statusCode).toBe(201);
    const userId = created.json<{ id: string }>().id;

    const roleChanged = await app.inject({
      method: "PATCH",
      url: `/auth/users/${userId}/role`,
      headers: { authorization: `Bearer ${token}` },
      payload: { role: "professor" }
    });
    expect(roleChanged.statusCode).toBe(200);
    expect(roleChanged.json<{ role: string }>().role).toBe("professor");

    const roleRestored = await app.inject({
      method: "PATCH",
      url: `/auth/users/${userId}/role`,
      headers: { authorization: `Bearer ${token}` },
      payload: { role: "student" }
    });
    expect(roleRestored.statusCode).toBe(200);

    const deleted = await app.inject({
      method: "DELETE",
      url: `/auth/users/${userId}`,
      headers: { authorization: `Bearer ${token}` }
    });
    expect(deleted.statusCode).toBe(200);

    const listed = await app.inject({
      method: "GET",
      url: `/auth/users?search=api${suffix}`,
      headers: { authorization: `Bearer ${token}` }
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json<unknown[]>()).toHaveLength(0);
  });

  it("returns inventory stock movements after stock-in", async () => {
    const stockIn = await app.inject({
      method: "PATCH",
      url: "/inventory/materials/m-001/stock-in",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        quantity: 2,
        remark: "api integration test"
      }
    });
    expect(stockIn.statusCode).toBe(200);

    const movements = await app.inject({
      method: "GET",
      url: "/inventory/stock-movements",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(movements.statusCode).toBe(200);
    expect(movements.json<Array<{ type: string; materialId: string; quantity: number }>>()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          materialId: "m-001",
          quantity: 2,
          type: "stock_in"
        })
      ])
    );
  });

  it("registers files with versions and downloads inline content", async () => {
    const suffix = Date.now();
    const contentBase64 = Buffer.from(`hello-${suffix}`, "utf8").toString("base64");
    const created = await app.inject({
      method: "POST",
      url: "/files",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        title: `文件测试${suffix}`,
        category: "template",
        tags: ["api", "version"],
        visibility: "public",
        description: "api integration test",
        originalName: `file-${suffix}.txt`,
        mimeType: "text/plain",
        sizeBytes: Buffer.byteLength(`hello-${suffix}`),
        contentBase64
      }
    });
    expect(created.statusCode).toBe(201);
    const file = created.json<{ id: string; title: string; currentVersion: number }>();
    expect(file.title).toBe(`文件测试${suffix}`);

    const listed = await app.inject({
      method: "GET",
      url: `/files?search=${suffix}`,
      headers: { authorization: `Bearer ${token}` }
    });
    expect(listed.statusCode).toBe(200);
    expect(listed.json<Array<{ title: string; currentVersion: number }>>()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          currentVersion: expect.any(Number),
          title: `文件测试${suffix}`
        })
      ])
    );

    const versions = await app.inject({
      method: "GET",
      url: `/files/${file.id}/versions`,
      headers: { authorization: `Bearer ${token}` }
    });
    expect(versions.statusCode).toBe(200);
    const versionId = versions.json<Array<{ id: string; version: number }>>()[0]?.id;
    expect(versionId).toBeTruthy();

    const download = await app.inject({
      method: "GET",
      url: `/files/${file.id}/versions/${versionId}/download`,
      headers: { authorization: `Bearer ${token}` }
    });
    expect(download.statusCode).toBe(200);
    expect(download.json<{ contentBase64: string }>().contentBase64).toBe(contentBase64);
  });

  it("creates meetings and publishes notifications", async () => {
    const suffix = Date.now();
    const created = await app.inject({
      method: "POST",
      url: "/meetings",
      headers: { authorization: `Bearer ${token}` },
      payload: {
        title: `接口会议${suffix}`,
        startsAt: new Date(Date.now() + 60_000).toISOString(),
        endsAt: new Date(Date.now() + 120_000).toISOString(),
        location: "测试会议室",
        onlineUrl: `https://meeting.tencent.com/${suffix}`,
        participantIds: ["u-admin"],
        summary: "api integration test"
      }
    });
    expect(created.statusCode).toBe(201);
    const meeting = created.json<{ id: string; title: string }>();
    expect(meeting.title).toBe(`接口会议${suffix}`);

    const attendance = await app.inject({
      method: "PATCH",
      url: `/api/v1/meetings/${meeting.id}/attendance`,
      headers: { authorization: `Bearer ${token}` },
      payload: { status: "accepted" }
    });
    expect(attendance.statusCode).toBe(200);
    expect(attendance.json<{ status: string }>().status).toBe("accepted");

    const minutes = await app.inject({
      method: "PATCH",
      url: `/api/v1/meetings/${meeting.id}/minutes`,
      headers: { authorization: `Bearer ${token}` },
      payload: { summary: "已完成接口评审，下一步补充会议纪要。", status: "completed" }
    });
    expect(minutes.statusCode).toBe(200);
    expect(minutes.json<{ status: string }>().status).toBe("completed");

    const meetings = await app.inject({
      method: "GET",
      url: "/meetings",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(meetings.statusCode).toBe(200);
    expect(meetings.json<Array<{ title: string }>>()).toEqual(
      expect.arrayContaining([expect.objectContaining({ title: `接口会议${suffix}` })])
    );

    const notifications = await app.inject({
      method: "GET",
      url: "/notifications",
      headers: { authorization: `Bearer ${token}` }
    });
    expect(notifications.statusCode).toBe(200);
    expect(notifications.json<Array<{ title: string }>>()).not.toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          title: `会议邀请：接口会议${suffix}`
        })
      ])
    );
  });
});
