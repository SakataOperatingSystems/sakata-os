"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition, type FormEvent } from "react";
import { deployOrganizationProduct } from "./actions";

type DeployableProduct = {
  code: string;
  name: string;
};

type Props = {
  organizationId: string;
  products: DeployableProduct[];
};

export default function DeployProductControl({
  organizationId,
  products,
}: Props) {
  const router = useRouter();
  const [productCode, setProductCode] = useState(products[0]?.code ?? "");
  const [notice, setNotice] = useState<{
    type: "success" | "error";
    message: string;
  } | null>(null);
  const [isPending, startTransition] = useTransition();

  function submitDeployment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    startTransition(async () => {
      try {
        const result = await deployOrganizationProduct(
          organizationId,
          productCode,
        );
        setNotice({
          type: "success",
          message: `${result.product_name ?? result.product_code} is deployed with ${result.active_module_count} active capabilities.`,
        });
        router.refresh();
      } catch (error) {
        setNotice({
          type: "error",
          message:
            error instanceof Error
              ? error.message
              : "Product deployment failed unexpectedly.",
        });
      }
    });
  }

  if (products.length === 0) {
    return null;
  }

  return (
    <section
      aria-label="Deploy product"
      className="mb-6 rounded-2xl border border-cyan-500/20 bg-cyan-500/5 p-5"
    >
      <h3 className="text-lg font-semibold text-cyan-100">
        Deploy an application
      </h3>
      <p className="mt-1 text-sm leading-6 text-slate-400">
        Assign an active product and its available capabilities to this
        organization using the platform deployment control.
      </p>
      <form
        className="mt-4 flex flex-col gap-3 sm:flex-row"
        onSubmit={submitDeployment}
      >
        <label className="sr-only" htmlFor="organization-product-code">
          Product to deploy
        </label>
        <select
          id="organization-product-code"
          value={productCode}
          onChange={(event) => setProductCode(event.target.value)}
          disabled={isPending}
          className="min-w-0 flex-1 rounded-xl border border-slate-700 bg-slate-950 px-4 py-3 text-sm text-white"
        >
          {products.map((product) => (
            <option key={product.code} value={product.code}>
              {product.name}
            </option>
          ))}
        </select>
        <button
          type="submit"
          disabled={isPending || !productCode}
          className="rounded-xl bg-cyan-300 px-5 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-200 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isPending ? "Deploying..." : "Deploy application"}
        </button>
      </form>
      {notice && (
        <p
          className={`mt-3 text-sm ${
            notice.type === "error" ? "text-rose-300" : "text-cyan-100"
          }`}
          role={notice.type === "error" ? "alert" : "status"}
          aria-live={notice.type === "error" ? "assertive" : "polite"}
        >
          {notice.message}
        </p>
      )}
    </section>
  );
}
