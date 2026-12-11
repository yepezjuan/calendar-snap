import App from "@/components/App";

// Read MOCK_PARSE at request time so the sample-mode banner matches the server.
export const dynamic = "force-dynamic";

export default function Page() {
  return <App sampleMode={process.env.MOCK_PARSE === "1"} />;
}
