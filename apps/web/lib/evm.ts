import type { EvmAddress, EvmCall, EvmHash, RemoteChain } from "@totalis/core";

interface Provider {
  request(call: { method: string; params?: unknown[] }): Promise<unknown>;
}

export interface EvmWallet {
  address: EvmAddress;
  send(call: EvmCall): Promise<EvmHash>;
}

/** Lets the customer choose one of their Ethereum wallets, and puts it on the chain we need. */
export async function connectEvm(chain: RemoteChain): Promise<EvmWallet> {
  if (!process.env.NEXT_PUBLIC_WALLETCONNECT_ID && !("ethereum" in window) && !hasNamedWallet()) {
    throw new Error("This browser has no Ethereum wallet. MetaMask or OKX Wallet will do.");
  }
  const { pickWallet } = await import("@/components/wallet/evm-picker");
  const picked = await pickWallet(chain.chainId);
  const provider = picked.provider as Provider;
  const address = picked.address as EvmAddress;
  await selectChain(provider, chain);
  return {
    address,
    send: async ({ to, data }) => {
      await selectChain(provider, chain);
      return (await provider.request({
        method: "eth_sendTransaction",
        params: [{ from: address, to, data }],
      })) as EvmHash;
    },
  };
}

/** Current wallets give their name when asked, so several can be installed side by side (EIP-6963). */
export function hasNamedWallet(): boolean {
  let found = false;
  const notice = () => {
    found = true;
  };
  window.addEventListener("eip6963:announceProvider", notice);
  window.dispatchEvent(new Event("eip6963:requestProvider"));
  window.removeEventListener("eip6963:announceProvider", notice);
  return found;
}

async function selectChain(provider: Provider, chain: RemoteChain): Promise<void> {
  const chainId = `0x${chain.chainId.toString(16)}`;
  try {
    await provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  } catch (error) {
    const UNKNOWN_CHAIN = 4902;
    if ((error as { code?: number }).code !== UNKNOWN_CHAIN) throw error;
    await provider.request({
      method: "wallet_addEthereumChain",
      params: [
        {
          chainId,
          chainName: chain.name,
          rpcUrls: [chain.rpcUrls[1] ?? chain.rpcUrls[0]],
          blockExplorerUrls: [chain.explorerUrl],
          nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 },
        },
      ],
    });
  }
}
