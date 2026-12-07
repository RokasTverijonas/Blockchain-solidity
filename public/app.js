let deployment;     // adresas ir ABI
let readShop;       // sutartis skaitymui (per Hardhat RPC)
let shop = null;    // sutartis rašymui (per MetaMask)
let account = null; // prijungta paskyra

function setStatus(text, type = "") {
    const e1 = document.getElementById("status");
    e1.textContent = text;
    e1.className = "status " + type;
}
function showError(e) {
    setStatus("Klaida: " + (e.shortMessage ?? e.message), "error");
}

async function main() {
    const response = await fetch("deployment.json");
    deployment = await response.json();

    const provider = new ethers.JsonRpcProvider(deployment.rpcUrl);
    readShop = new ethers.Contract(deployment.address, deployment.abi, provider);

    document.getElementById("itemName").textContent = await readShop.itemName();
    document.getElementById("price").textContent = ethers.formatEther(await readShop.price()) + " ETH";
    document.getElementById("orderCount").textContent = await readShop.orderCount();

    document.getElementById("contract").textContent = "Sutartis " + deployment.address;
    setStatus("Sutartis rasta. Prisijunk su Metamask");
}

async function connect() {
    if (!window.ethereum) throw new Error("MetaMask nerastas. Įdiek MetaMask plėtinį.");

    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    account = accounts[0];


    const chainId = BigInt(await window.ethereum.request({ method: "eth_chainId" }));
    if (chainId !== BigInt(deployment.chainId)) {
        shop = null;
        throw new Error("Metamask prijungtas prie tinklo " + chainId + ". Pasirink Hardhat Local (" + deployment.chainId + ").");
    }

    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    shop = new ethers.Contract(deployment.address, deployment.abi, signer);

    const seller = await readShop.seller();
    const isSeller = account.toLowerCase() === seller.toLowerCase();
    document.getElementById("account").textContent = account;
    document.getElementById("role").textContent = isSeller ? "Rolė: pardavėjas" : "Rolė: pirkėjas / kurjeris";
    document.getElementById("network").textContent = "Tinklas: Hardhat Local (chain " + chainId + ")";

    document.getElementById("welcome").hidden = true;
    document.getElementById("app").hidden = false;
    document.getElementById("connect").hidden = true;

    setStatus("Prisijungta.", "ok");
}

document.getElementById("connect").onclick = () => connect().catch(showError);
document.getElementById("connectHero").onclick = () => connect().catch(showError);

if (window.ethereum) {
    window.ethereum.on("accountsChanged", () => connect().catch(showError));
    window.ethereum.on("chainChanged", () => connect().catch(showError));
}

main().catch(showError);