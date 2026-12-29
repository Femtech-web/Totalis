"use client";

import "@rainbow-me/rainbowkit/styles.css";
import {
  connectorsForWallets,
  darkTheme,
  lightTheme,
  RainbowKitProvider,
  useConnectModal,
} from "@rainbow-me/rainbowkit";
import {
  baseAccount,
  injectedWallet,
  metaMaskWallet,
  okxWallet,
  rainbowWallet,
  trustWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { createConfig, http, useAccount, WagmiProvider, type Connector } from "wagmi";
import { base, baseSepolia } from "wagmi/chains";
import { hasNamedWallet } from "@/lib/evm";

export interface PickedWallet {
  address: string;
  provider: unknown;
}

/** Wallets on a phone need a WalletConnect project. Without one, the browser's own are listed. */
const PROJECT = process.env.NEXT_PUBLIC_WALLETCONNECT_ID ?? "";
const APP = "Totalis";

function newConfig() {
  const wallets = [
    ...(PROJECT
      ? [metaMaskWallet, okxWallet, baseAccount, rainbowWallet, trustWallet, walletConnectWallet]
      : []),
    // An older wallet without a name. Next to named ones it could open any of them.
    ...(hasNamedWallet() ? [] : [injectedWallet]),
  ];
  return createConfig({
    chains: [base, baseSepolia],
    transports: { [base.id]: http(), [baseSepolia.id]: http() },
    connectors: wallets.length
      ? connectorsForWallets([{ groupName: "Wallets", wallets }], {
          appName: APP,
          projectId: PROJECT,
        })
      : [],
    // Nothing is remembered, so the customer chooses a wallet every time.
    storage: null,
  });
}

const theme = () => {
  const dark = document.documentElement.dataset.theme === "dark";
  const look = (dark ? darkTheme : lightTheme)({ borderRadius: "none", overlayBlur: "none" });
  return {
    ...look,
    colors: {
      ...look.colors,
      accentColor: "var(--color-blue)",
      modalBackground: "var(--color-surface)",
      modalBorder: "var(--color-line)",
      modalText: "var(--color-ink)",
      modalTextSecondary: "var(--color-slate)",
      modalTextDim: "var(--color-steel)",
      menuItemBackground: "var(--color-wash)",
      closeButton: "var(--color-slate)",
      closeButtonBackground: "var(--color-wash)",
      generalBorder: "var(--color-line)",
    },
    fonts: { body: "var(--font-sans)" },
  };
};

function Chooser({
  onPick,
  onClose,
}: {
  onPick: (connector: Connector, address: string) => void;
  onClose: () => void;
}) {
  const { connectModalOpen, openConnectModal } = useConnectModal();
  const { address, connector, isConnected } = useAccount();
  const step = useRef<"new" | "asked" | "open">("new");

  useEffect(() => {
    if (isConnected && connector && address) onPick(connector, address);
    else if (connectModalOpen) step.current = "open";
    else if (step.current === "open") onClose();
    else if (step.current === "new" && openConnectModal) {
      step.current = "asked";
      openConnectModal();
    }
  }, [address, connectModalOpen, connector, isConnected, onClose, onPick, openConnectModal]);

  return null;
}

/** Shows every Ethereum wallet this browser has and resolves with the one that was connected. */
export function pickWallet(chainId: number): Promise<PickedWallet> {
  const container = document.body.appendChild(document.createElement("div"));
  const root = createRoot(container);
  return new Promise<PickedWallet>((resolve, reject) => {
    root.render(
      <WagmiProvider config={newConfig()} reconnectOnMount={false}>
        <QueryClientProvider client={new QueryClient()}>
          <RainbowKitProvider
            appInfo={{ appName: APP }}
            initialChain={chainId}
            modalSize="compact"
            theme={theme()}
          >
            <Chooser
              onPick={(connector, address) =>
                void connector
                  .getProvider()
                  .then((provider) => resolve({ address, provider }), reject)
              }
              onClose={() => reject(new Error("No wallet was chosen."))}
            />
          </RainbowKitProvider>
        </QueryClientProvider>
      </WagmiProvider>,
    );
  }).finally(() => {
    root.unmount();
    container.remove();
  });
}
