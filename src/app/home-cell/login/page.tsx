import PinSignIn from "@/components/PinSignIn";

export default function Page() {
  return (
    <PinSignIn
      title="Home Cell leaders"
      endpoint="/api/home-cell/login"
      next="/home-cell"
      homeCell
      help="Forgot your PIN? Get a code by email, or call your Coordinator."
      forgotHref="/home-cell/forgot-pin"
    />
  );
}
