import fs from "node:fs/promises";
import { network } from "hardhat";

const ITEM_NAME = "Laikrodis";

const { ethers } = await network.getOrCreate();

const { chainId } = await ethers.provider.getNetwork();
const isSepolia = chainId === 11155111n;
if (chainId !== 31337n && !isSepolia) {
    throw new Error(`Expected chain 31337 or 11155111, got ${chainId}`);
}

// Sepolia: maža kaina (ETH iš faucet) ir ilgesni terminai (transakcijos lėtesnės)
const PRICE = isSepolia ? 10n ** 15n : 10n ** 18n; // 0.001 ETH arba 1 ETH
const DELIVERY_PERIOD = isSepolia ? 300n : 120n;
const CONFIRM_PERIOD = isSepolia ? 300n : 120n;
const RPC_URL = isSepolia ? "https://ethereum-sepolia-rpc.publicnode.com" : "http://127.0.0.1:8545";

const [seller, buyer, courier] = await ethers.getSigners();

const shop = await ethers.deployContract("Shop", [ITEM_NAME, PRICE, DELIVERY_PERIOD, CONFIRM_PERIOD]);
await shop.waitForDeployment();
const address = await shop.getAddress();
const receipt = await shop.deploymentTransaction().wait();

const artifact = await fs.readFile("artifacts/contracts/Shop.sol/Shop.json", "utf8");
const deployment = {
    chainId: Number(chainId),
    rpcUrl: RPC_URL,
    deployBlock: receipt.blockNumber,
    address,
    abi: JSON.parse(artifact).abi,
};

await fs.mkdir("public", { recursive: true });
await fs.writeFile("public/deployment.json", JSON.stringify(deployment, null, 2));

console.log(`Shop deployed to ${address}`);
console.log(`Item: ${ITEM_NAME}, price: ${ethers.formatEther(PRICE)} ETH`);
console.log(`Seller  (Account #0): ${seller.address}`);
if (!isSepolia) {
    console.log(`Buyer   (Account #1): ${buyer.address}`);
    console.log(`Courier (Account #2): ${courier.address}`);
}

console.log("Saved address and ABI to public/deployment.json");