let deployment;     // adresas ir ABI
let readShop;       // sutartis skaitymui (per Hardhat RPC)
let shop = null;    // sutartis rašymui (per MetaMask)
let account = null; // prijungta paskyra
let busy = false; //ar vyksta dabar transakcija?

const STATE_NAMES = ["Apmokėta", "Patvirtinta", "Pristatyta", "Užbaigta", "Atšaukta", "Grąžinta"];

const PAID = 0, CONFIRMED = 1, DELIVERED = 2, COMPLETED = 3;

function same(a, b) {
    return a !== null && b !== null && a.toLowerCase() === b.toLowerCase();
}

function short(address) {
    return address.slice(0, 6) + "..." + address.slice(-4);
}

function nowSeconds() {
    return BigInt(Math.floor(Date.now() / 1000));
}

function formatTime(seconds) {
    const s = Number(seconds);
    return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0");
}


function setStatus(text, type = "") {
    const e1 = document.getElementById("status");
    e1.textContent = text;
    e1.className = "status " + type;
}
function showError(e) {
    let text = e.reason ?? e.shortMessage ?? e.message;
    if (e.code === "ACTION_REJECTED") {
        text = "transakcija atmesta Metamask lange."
    }
    setStatus("Klaida: " + text, "error");
}

async function main() {
    const response = await fetch("deployment.json");
    deployment = await response.json();

    const provider = new ethers.JsonRpcProvider(deployment.rpcUrl);
    readShop = new ethers.Contract(deployment.address, deployment.abi, provider);


    document.getElementById("contract").textContent = "Sutartis " + deployment.address;
    await showInfo();
    setStatus("Sutartis rasta. Prisijunk su Metamask");
}

async function showInfo() {
    const price = await readShop.price();

    document.getElementById("itemName").textContent = await readShop.itemName();
    document.getElementById("price").textContent = ethers.formatEther(price) + " ETH";
    document.getElementById("orderCount").textContent = await readShop.orderCount();
    document.getElementById("buy").textContent = "Pirkti už " + ethers.formatEther(price) + " ETH";

    const seller = await readShop.seller();
    const isSeller = same(account, seller);
    document.getElementById("buy").disabled = shop === null || isSeller || busy;

    await showOrders();
    await showEvents();
}

async function showOrders() {
    const orders = await readShop.getOrders();
    const seller = await readShop.seller();
    const list = document.getElementById("orders");
    list.innerHTML = "";

    const isSeller = same(account, seller);
    document.getElementById("ordersTitle").textContent = isSeller ? "Visi užsakymai" : "Mano užsakymai";
    let shown = 0;

    for (let id = orders.length - 1; id >= 0; id--) {
        const order = orders[id];
        const isBuyer = same(account, order.buyer);
        const isCourier = same(account, order.courier);

        if (!isSeller && !isBuyer && !isCourier) {
            continue;
        }
        shown++;

        const state = Number(order.state);
        const courier = order.courier === ethers.ZeroAddress ? "nepriskirtas" : short(order.courier);

        const card = document.getElementById("orderTemplate").content.cloneNode(true);
        card.querySelector(".order-id").textContent = "#" + id;
        card.querySelector(".order-state").textContent = STATE_NAMES[state];
        card.querySelector(".order-state").classList.add("state-" + state);
        card.querySelector(".order-buyer").textContent = short(order.buyer);
        card.querySelector(".order-courier").textContent = courier;

        const now = nowSeconds();
        let deadlineText = "";
        if (state === CONFIRMED) {
            deadlineText = now <= order.deliveryDeadline
                ? "pristatyti liko " + formatTime(order.deliveryDeadline - now)
                : "pristatymo terminas praėjo";
        }
        if (state === DELIVERED) {
            deadlineText = now <= order.confirmDeadline
                ? "patvirtinti gavimą liko " + formatTime(order.confirmDeadline - now)
                : "gavimo patvirtinimo terminas praėjo";
        }
        card.querySelector(".order-deadline").textContent = deadlineText;


        if (state === PAID && isBuyer) {
            addButton(card, "Atšaukti", () => sendTx("Užsakymo #" + id + " atšaukimas", () => shop.cancel(id)));
        }

        if (state === DELIVERED && isBuyer) {
            addButton(card, "Patvirtinti gavimą", () => sendTx("Užsakymo #" + id + " gavimas", () => shop.confirmReceived(id)));
        }

        if (state === PAID && isSeller) {
            const input = document.createElement("input");
            input.placeholder = "Kurjerio adresas 0x...";
            card.querySelector(".actions").append(input);
            addButton(card, "Patvirtinti ir priskirti kurjerį", () => confirmOrder(id, input.value));
        }
        if (state === COMPLETED && isSeller && !order.paidOut) {
            addButton(card, "Atsiimti pinigus", () => sendTx("Užsakymo #" + id + " išmokėjimas", () => shop.withdraw(id)));
        }

        if (state === CONFIRMED && isCourier && now <= order.deliveryDeadline) {
            addButton(card, "Pažymėti pristatytą", () => sendTx("Užsakymo #" + id + " pristatymas", () => shop.markDelivered(id)));
        }
        if (state === CONFIRMED && isBuyer && now > order.deliveryDeadline) {
            addButton(card, "Atgauti pinigus", () => sendTx("Užsakymo #" + id + " grąžinimas", () => shop.refundAfterDeadline(id)));
        }
        if (state === DELIVERED && isSeller && now > order.confirmDeadline) {
            addButton(card, "Užbaigti po termino", () => sendTx("Užsakymo #" + id + " užbaigimas", () => shop.completeAfterTimeout(id)));
        }

        list.append(card);
    }

        if (shown === 0) {
        list.textContent = isSeller ? "Užsakymų dar nėra." : "Tu dar neturi užsakymų.";
    }
}

async function showEvents() {
    // Visi šios sutarties įvykiai nuo diegimo bloko iki paskutinio
    const logs = await readShop.queryFilter("*", deployment.deployBlock, "latest");
    const list = document.getElementById("events");
    list.innerHTML = "";

    if (logs.length === 0) {
        list.textContent = "Įvykių dar nėra.";
        return;
    }

    // 10 paskutinių, naujausias viršuje
    for (const log of logs.slice(-10).reverse()) {
        const li = document.createElement("li");
        li.textContent = log.eventName + " · užsakymas #" + log.args.orderId
            + " · " + short(log.args[1]) + " · blokas " + log.blockNumber;
        list.append(li);
    }
}

const NETWORK_NAMES = { 31337: "Hardhat Local", 11155111: "Sepolia" };

async function connect() {
    if (!window.ethereum) throw new Error("MetaMask nerastas. Įdiek MetaMask plėtinį.");

    const accounts = await window.ethereum.request({ method: "eth_requestAccounts" });
    account = accounts[0];


    const chainId = BigInt(await window.ethereum.request({ method: "eth_chainId" }));
    if (chainId !== BigInt(deployment.chainId)) {
        shop = null;
        await showInfo();
        throw new Error("Metamask prijungtas prie tinklo " + chainId + ". Pasirink " + NETWORK_NAMES[deployment.chainId] + " (" + deployment.chainId + ").");
    }

    const provider = new ethers.BrowserProvider(window.ethereum);
    const signer = await provider.getSigner();
    shop = new ethers.Contract(deployment.address, deployment.abi, signer);

    const seller = await readShop.seller();
    const isSeller = account.toLowerCase() === seller.toLowerCase();
    document.getElementById("account").textContent = account;
    document.getElementById("role").textContent = isSeller ? "Rolė: pardavėjas" : "Rolė: pirkėjas / kurjeris";
    document.getElementById("network").textContent = "Tinklas: " + NETWORK_NAMES[deployment.chainId] + " (chain " + chainId + ")";

    document.getElementById("welcome").hidden = true;
    document.getElementById("app").hidden = false;
    document.getElementById("connect").hidden = true;

    await showInfo();
    setStatus("Prisijungta.", "ok");
}

async function sendTx(label, action) {
    busy = true;
    await showInfo();
    try {
        setStatus(label + ": patvirtink transakciją Metamask lange...", "pending");
        const tx = await action();

        setStatus(label + ": išsiųsta, laukiama bloko...", "pending");
        const receipt = await tx.wait();

        setStatus(label + ": įvykdyta bloke " + receipt.blockNumber + ".", "ok");
    } finally {
        busy = false;
        await showInfo();
    }
}

function addButton(card, text, action) {
    const button = document.createElement("button");
    button.textContent = text;
    button.disabled = busy || shop === null;
    button.onclick = () => action().catch(showError);
    card.querySelector(".actions").append(button);
}

async function buy() {
    const price = await readShop.price();
    await sendTx("Pirkimas", () => shop.buy({ value: price }));
}

async function confirmOrder(id, courier) {
    courier = courier.trim();
    if (!ethers.isAddress(courier)) {
        throw new Error("neteisingas kurjerio adresas.");
    }
    await sendTx("Užsakymo #" + id + " patvirtinimas", () => shop.confirmOrder(id, courier));
}

document.getElementById("connect").onclick = () => connect().catch(showError);
document.getElementById("connectHero").onclick = () => connect().catch(showError);
document.getElementById("buy").onclick = () => buy().catch(showError);
document.getElementById("refresh").onclick = () => showInfo().catch(showError);

if (window.ethereum) {
    window.ethereum.on("accountsChanged", () => connect().catch(showError));
    window.ethereum.on("chainChanged", () => connect().catch(showError));
}

setInterval(() => {
    const typing = document.activeElement.tagName === "INPUT";
    if (account !== null && !busy && !typing) {
        showOrders().catch(showError);
    }
}, 5000);

main().catch(showError);