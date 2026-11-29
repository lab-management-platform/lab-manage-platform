import { useMemo, useState } from "react";
import { EmptyState, SectionCard, StatusBadge } from "../shared/Ui";
import type {
  Actor,
  InventoryApplication,
  InventoryCategory,
  InventoryLoan,
  Material,
  Project,
  StockMovement,
  Summary
} from "../../types";

interface InventoryPageProps {
  actor: Actor;
  summary: Summary;
  categories: InventoryCategory[];
  materials: Material[];
  applications: InventoryApplication[];
  stockMovements: StockMovement[];
  loans: InventoryLoan[];
  projects: Project[];
  selectedProjectId: string;
  onSubmitApplication: (payload: {
    materialId: string;
    quantity: number;
    reason: string;
    projectId?: string;
  }) => Promise<void>;
  onStockIn: (payload: { materialId: string; quantity: number; remark: string }) => Promise<void>;
  onReturnLoan: (loanId: string) => Promise<void>;
  onCreateCategory: (payload: {
    code: string;
    name: string;
    returnRequired: boolean;
    quantityMode: "quantity" | "serialized";
    serialRequired: boolean;
    dynamicSchema: Record<string, unknown>;
  }) => Promise<void>;
  onCreateMaterial: (payload: {
    name: string;
    spec: string;
    stock: number;
    warnStock: number;
    unit: string;
    location: string;
    manager?: string;
    categoryId: string;
  }) => Promise<void>;
  onReviewApplication: (
    applicationId: string,
    action: "approve" | "reject",
    remark: string
  ) => Promise<void>;
}

export function InventoryPage({
  actor,
  summary,
  categories = [],
  materials = [],
  applications = [],
  stockMovements = [],
  loans = [],
  projects = [],
  selectedProjectId,
  onSubmitApplication,
  onStockIn,
  onReturnLoan,
  onCreateCategory,
  onCreateMaterial,
  onReviewApplication
}: InventoryPageProps) {
  const [selectedMaterialId, setSelectedMaterialId] = useState(materials[0]?.id ?? "");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("课题实验耗材申请");
  const [stockInQuantity, setStockInQuantity] = useState(10);
  const [reviewRemark, setReviewRemark] = useState("库存确认无误，批准领用。");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [categoryDraft, setCategoryDraft] = useState({
    code: "",
    name: "",
    returnRequired: false,
    quantityMode: "quantity" as "quantity" | "serialized",
    serialRequired: false,
    dynamicFields: ""
  });
  const [materialDraft, setMaterialDraft] = useState({
    name: "",
    spec: "",
    categoryId: "",
    unit: "",
    stock: 0,
    warnStock: 2,
    location: "",
    manager: ""
  });

  const visibleMaterials = useMemo(
    () =>
      categoryFilter === "all"
        ? materials
        : materials.filter((material) => material.categoryId === categoryFilter),
    [categoryFilter, materials]
  );
  const selectedMaterial =
    visibleMaterials.find((material) => material.id === selectedMaterialId) ?? visibleMaterials[0];
  const filteredApplications = useMemo(
    () =>
      selectedProjectId
        ? applications.filter((item) => item.projectId === selectedProjectId || !item.projectId)
        : applications,
    [applications, selectedProjectId]
  );
  const recentMovements = stockMovements.slice(0, 6);
  const activeLoans = loans.filter((loan) => loan.status !== "returned");

  return (
    <div className="page-grid">
      <div className="split-layout three">
        <article className="summary-card">
          <span>耗材总数</span>
          <strong>{summary.materialCount}</strong>
          <small>库存与目录联动</small>
        </article>
        <article className="summary-card">
          <span>低库存预警</span>
          <strong>{summary.lowStockCount}</strong>
          <small>需补货清单</small>
        </article>
        <article className="summary-card">
          <span>审批处理中</span>
          <strong>{summary.pendingApplications}</strong>
          <small>等待管理员/教授处理</small>
        </article>
      </div>

      {actor.permissions.includes("inventory:stock") ? (
        <SectionCard title="新增物资 / 器材" eyebrow="Add material">
          <form
            className="inventory-category-form"
            onSubmit={async (event) => {
              event.preventDefault();
              await onCreateMaterial({
                name: materialDraft.name.trim(),
                spec: materialDraft.spec.trim(),
                categoryId: materialDraft.categoryId || categories[0]?.id || "category-consumable",
                unit: materialDraft.unit.trim(),
                stock: materialDraft.stock,
                warnStock: materialDraft.warnStock,
                location: materialDraft.location.trim(),
                manager: materialDraft.manager.trim() || undefined
              });
              setMaterialDraft({
                name: "",
                spec: "",
                categoryId: "",
                unit: "",
                stock: 0,
                warnStock: 2,
                location: "",
                manager: ""
              });
            }}
          >
            <label>
              物资名称
              <input
                required
                value={materialDraft.name}
                onChange={(event) =>
                  setMaterialDraft((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="例如 示波器探头"
              />
            </label>
            <label>
              规格型号
              <input
                required
                value={materialDraft.spec}
                onChange={(event) =>
                  setMaterialDraft((current) => ({ ...current, spec: event.target.value }))
                }
                placeholder="例如 100MHz / 1x-10x"
              />
            </label>
            <label>
              所属类别
              <select
                value={materialDraft.categoryId || categories[0]?.id || "category-consumable"}
                onChange={(event) =>
                  setMaterialDraft((current) => ({ ...current, categoryId: event.target.value }))
                }
              >
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}（{category.returnRequired ? "需归还" : "不归还"}）
                  </option>
                ))}
              </select>
            </label>
            <label>
              单位
              <input
                required
                value={materialDraft.unit}
                onChange={(event) =>
                  setMaterialDraft((current) => ({ ...current, unit: event.target.value }))
                }
                placeholder="例如 盒 / 块 / 根 / 台"
              />
            </label>
            <label>
              初始库存
              <input
                type="number"
                min={0}
                required
                value={materialDraft.stock}
                onChange={(event) =>
                  setMaterialDraft((current) => ({
                    ...current,
                    stock: Math.max(0, Number(event.target.value) || 0)
                  }))
                }
              />
            </label>
            <label>
              低库存预警值
              <input
                type="number"
                min={0}
                required
                value={materialDraft.warnStock}
                onChange={(event) =>
                  setMaterialDraft((current) => ({
                    ...current,
                    warnStock: Math.max(0, Number(event.target.value) || 0)
                  }))
                }
              />
            </label>
            <label>
              存放位置
              <input
                required
                value={materialDraft.location}
                onChange={(event) =>
                  setMaterialDraft((current) => ({ ...current, location: event.target.value }))
                }
                placeholder="例如 B-02 测试仪器柜"
              />
            </label>
            <label>
              负责人（可选）
              <input
                value={materialDraft.manager}
                onChange={(event) =>
                  setMaterialDraft((current) => ({ ...current, manager: event.target.value }))
                }
                placeholder="留空默认为当前账号"
              />
            </label>
            <button className="primary-button">新增物资</button>
          </form>
        </SectionCard>
      ) : null}

      {actor.permissions.includes("inventory:stock") ? (
        <SectionCard title="类别规则管理" eyebrow="Category rules">
          <form
            className="inventory-category-form"
            onSubmit={async (event) => {
              event.preventDefault();
              await onCreateCategory({
                code: categoryDraft.code.trim(),
                name: categoryDraft.name.trim(),
                returnRequired: categoryDraft.returnRequired,
                quantityMode: categoryDraft.quantityMode,
                serialRequired: categoryDraft.serialRequired,
                dynamicSchema: Object.fromEntries(
                  categoryDraft.dynamicFields
                    .split(",")
                    .map((field) => field.trim())
                    .filter(Boolean)
                    .map((field) => [field, field])
                )
              });
              setCategoryDraft({
                code: "",
                name: "",
                returnRequired: false,
                quantityMode: "quantity",
                serialRequired: false,
                dynamicFields: ""
              });
            }}
          >
            <label>
              类别编码
              <input
                required
                value={categoryDraft.code}
                onChange={(event) =>
                  setCategoryDraft((current) => ({ ...current, code: event.target.value }))
                }
                placeholder="例如 reagent"
              />
            </label>
            <label>
              类别名称
              <input
                required
                value={categoryDraft.name}
                onChange={(event) =>
                  setCategoryDraft((current) => ({ ...current, name: event.target.value }))
                }
                placeholder="例如 试剂"
              />
            </label>
            <label>
              数量模式
              <select
                value={categoryDraft.quantityMode}
                onChange={(event) =>
                  setCategoryDraft((current) => ({
                    ...current,
                    quantityMode: event.target.value as "quantity" | "serialized"
                  }))
                }
              >
                <option value="quantity">按数量</option>
                <option value="serialized">按序列号</option>
              </select>
            </label>
            <label>
              动态属性（逗号分隔）
              <input
                value={categoryDraft.dynamicFields}
                onChange={(event) =>
                  setCategoryDraft((current) => ({ ...current, dynamicFields: event.target.value }))
                }
                placeholder="品牌,型号,保存温度"
              />
            </label>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={categoryDraft.returnRequired}
                onChange={(event) =>
                  setCategoryDraft((current) => ({
                    ...current,
                    returnRequired: event.target.checked
                  }))
                }
              />
              借出后需要归还
            </label>
            <label className="checkbox-field">
              <input
                type="checkbox"
                checked={categoryDraft.serialRequired}
                onChange={(event) =>
                  setCategoryDraft((current) => ({
                    ...current,
                    serialRequired: event.target.checked
                  }))
                }
              />
              必须登记序列号
            </label>
            <button className="primary-button">新增类别</button>
          </form>
        </SectionCard>
      ) : null}

      <div className="split-layout">
        <SectionCard title="物资目录" eyebrow="Inventory catalog">
          <div className="inventory-category-toolbar">
            <label>
              物资类别
              <select
                value={categoryFilter}
                onChange={(event) => setCategoryFilter(event.target.value)}
              >
                <option value="all">全部类别</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
            </label>
            <div className="inventory-category-rules">
              {categories.map((category) => (
                <span key={category.id} className="panel-tag">
                  {category.name} · {category.returnRequired ? "需归还" : "不归还"}
                  {category.serialRequired ? " · 序列号" : ""}
                </span>
              ))}
            </div>
          </div>
          {visibleMaterials.length === 0 ? (
            <EmptyState title="暂无该类别物资" text="请切换类别或联系管理员维护物资目录。" />
          ) : (
            <div className="catalog-grid">
              {visibleMaterials.map((material) => (
                <button
                  key={material.id}
                  type="button"
                  className={
                    material.id === selectedMaterial?.id ? "catalog-card active" : "catalog-card"
                  }
                  onClick={() => setSelectedMaterialId(material.id)}
                >
                  <div>
                    <strong>{material.name}</strong>
                    <small>{material.spec}</small>
                    <small>
                      {material.returnRequired ? "器材 · 需归还" : "耗材 · 领用后不归还"}
                    </small>
                  </div>
                  <div className="catalog-meta">
                    <span>{material.location}</span>
                    <StatusBadge tone={material.stock <= material.warnStock ? "danger" : "active"}>
                      {material.stock <= material.warnStock ? "预警" : "充足"}
                    </StatusBadge>
                  </div>
                </button>
              ))}
            </div>
          )}
        </SectionCard>

        <SectionCard title="申请、借用与入库" eyebrow="Actions">
          {!selectedMaterial ? (
            <EmptyState
              title="暂无物资数据"
              text="接口返回物资后，这里会显示领用、借用与入库操作。"
            />
          ) : (
            <div className="column-layout">
              <article className="detail-card">
                <strong>{selectedMaterial.name}</strong>
                <p>
                  {selectedMaterial.spec} · 负责人 {selectedMaterial.manager}
                </p>
                <div className="meta-grid">
                  <span>
                    库存：{selectedMaterial.stock} {selectedMaterial.unit}
                  </span>
                  <span>
                    预警线：{selectedMaterial.warnStock} {selectedMaterial.unit}
                  </span>
                  <span>位置：{selectedMaterial.location}</span>
                </div>
              </article>

              <form
                className="form-grid compact"
                onSubmit={async (event) => {
                  event.preventDefault();
                  await onSubmitApplication({
                    materialId: selectedMaterial.id,
                    quantity,
                    reason,
                    projectId: selectedProjectId || undefined
                  });
                }}
              >
                <label>
                  领用数量
                  <input
                    type="number"
                    min={1}
                    value={quantity}
                    onChange={(event) => setQuantity(Number(event.target.value))}
                  />
                </label>
                <label>
                  关联项目
                  <select value={selectedProjectId} disabled>
                    <option value="">{projects.length ? "全部项目视图" : "暂无项目"}</option>
                    {projects.map((project) => (
                      <option key={project.id} value={project.id}>
                        {project.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  申请说明
                  <textarea value={reason} onChange={(event) => setReason(event.target.value)} />
                </label>
                <button className="primary-button">提交申请</button>
              </form>

              {actor.permissions.includes("inventory:stock") ? (
                <form
                  className="inline-form"
                  onSubmit={async (event) => {
                    event.preventDefault();
                    await onStockIn({
                      materialId: selectedMaterial.id,
                      quantity: stockInQuantity,
                      remark: "前端工作台入库登记"
                    });
                  }}
                >
                  <input
                    type="number"
                    min={1}
                    value={stockInQuantity}
                    onChange={(event) => setStockInQuantity(Number(event.target.value))}
                  />
                  <button className="secondary-button">登记入库</button>
                </form>
              ) : null}
            </div>
          )}
        </SectionCard>
      </div>

      <div className="split-layout">
        <SectionCard title="申请队列" eyebrow="Applications">
          <div className="data-list">
            {filteredApplications.length === 0 ? (
              <EmptyState
                title="当前没有申请记录"
                text="提交领用申请后，审批队列会在这里集中展示。"
              />
            ) : (
              filteredApplications.map((item) => (
                <article key={item.id} className="approval-card">
                  <div>
                    <strong>{item.materialName}</strong>
                    <small>
                      {item.applicantName} · {item.quantity}
                    </small>
                  </div>
                  <p>{item.reason}</p>
                  <div className="row-inline">
                    <StatusBadge
                      tone={
                        item.status === "approved"
                          ? "active"
                          : item.status === "rejected"
                            ? "danger"
                            : "pending"
                      }
                    >
                      {item.status === "pending"
                        ? "待审批"
                        : item.status === "approved"
                          ? "已批准"
                          : "已拒绝"}
                    </StatusBadge>
                    {item.status === "pending" &&
                    actor.permissions.includes("inventory:approve") ? (
                      <div className="row-inline">
                        <button
                          type="button"
                          className="tertiary-button"
                          onClick={() => onReviewApplication(item.id, "approve", reviewRemark)}
                        >
                          批准
                        </button>
                        <button
                          type="button"
                          className="tertiary-button ghost-tone"
                          onClick={() =>
                            onReviewApplication(item.id, "reject", "请补充实验说明后重新提交。")
                          }
                        >
                          驳回
                        </button>
                      </div>
                    ) : null}
                  </div>
                </article>
              ))
            )}
          </div>
          {actor.permissions.includes("inventory:approve") ? (
            <label>
              审批备注模板
              <input
                value={reviewRemark}
                onChange={(event) => setReviewRemark(event.target.value)}
              />
            </label>
          ) : null}
        </SectionCard>

        <SectionCard title="库存流水" eyebrow="Movements">
          <div className="data-list">
            {recentMovements.length === 0 ? (
              <EmptyState title="暂无流水" text="入库和领用出库都会生成可追溯记录。" />
            ) : (
              recentMovements.map((movement) => (
                <article key={movement.id} className="list-row">
                  <div>
                    <strong>{movement.materialName}</strong>
                    <small>{movement.remark}</small>
                  </div>
                  <div className="row-inline">
                    <small>
                      {movement.type === "stock_in"
                        ? "入库"
                        : movement.type === "return"
                          ? "器材归还"
                          : "领用出库"}
                    </small>
                    <span className="numeric">{movement.quantity}</span>
                  </div>
                </article>
              ))
            )}
          </div>
        </SectionCard>

        <SectionCard title="器材借还" eyebrow="Loans">
          {activeLoans.length === 0 ? (
            <EmptyState title="暂无待归还器材" text="器材审批通过后会在这里生成应还记录。" />
          ) : (
            <div className="data-list">
              {activeLoans.map((loan) => (
                <article key={loan.id} className="list-row">
                  <div>
                    <strong>{loan.materialName}</strong>
                    <small>
                      {loan.borrowerName} · 应还 {new Date(loan.dueAt).toLocaleDateString("zh-CN")}
                    </small>
                  </div>
                  <div className="row-inline">
                    <StatusBadge tone={loan.status === "overdue" ? "danger" : "active"}>
                      {loan.status === "overdue" ? "已逾期" : "借用中"}
                    </StatusBadge>
                    {loan.borrowerId === actor.id ||
                    actor.permissions.includes("inventory:approve") ? (
                      <button
                        className="tertiary-button"
                        onClick={() => void onReturnLoan(loan.id)}
                      >
                        登记归还
                      </button>
                    ) : null}
                  </div>
                </article>
              ))}
            </div>
          )}
        </SectionCard>
      </div>
    </div>
  );
}
