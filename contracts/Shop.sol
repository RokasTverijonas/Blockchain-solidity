// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

contract Shop {
    enum State {
        Paid,
        Confirmed,
        Delivered,
        Completed,
        Cancelled,
        Refunded
    }

    // v0.3 (gas): terminai uint64 ir sudėti šalia adresų, kad užsakymas užimtų 2 storage langelius vietoj 4
    struct Order {
        address buyer;
        uint64 deliveryDeadline;
        address courier;
        State state;
        bool paidOut;
        uint64 confirmDeadline;
    }

    address public immutable seller;
    uint256 public immutable price;
    string public itemName;
    
    uint256 public immutable deliveryPeriod;
    uint256 public immutable confirmPeriod;

    Order[] public orders;

    event Purchased(uint256 indexed orderId, address indexed buyer, uint256 amount);
    event OrderCancelled(uint256 indexed orderId, address indexed buyer, uint256 refund);
    event OrderConfirmed(uint256 indexed orderId, address indexed courier, uint256 deliveryDeadline);
    event Delivered(uint256 indexed orderId, address indexed courier, uint256 confirmDeadline);
    event Received(uint256 indexed orderId, address indexed buyer);
    event Withdrawn(uint256 indexed orderId, address indexed seller, uint256 amount);

    event Refunded(uint256 indexed orderId, address indexed buyer, uint256 amount);
    event AutoCompleted(uint256 indexed orderId, address indexed seller);

    modifier onlySeller() {
        require(msg.sender == seller, "Only seller");
        _;
    }

    modifier orderExists(uint256 orderId) {
        require(orderId < orders.length, "Invalid order");
        _;
    }

    modifier onlyBuyer(uint256 orderId) {
        require(msg.sender == orders[orderId].buyer, "Only buyer");
        _;
    }

    modifier onlyCourier(uint256 orderId) {
        require(msg.sender == orders[orderId].courier, "Only courier");
        _;
    }

    modifier inState(uint256 orderId, State expected) {
        require(orders[orderId].state == expected, "Wrong state");
        _;
    }

    constructor(
        string memory _itemName,
        uint256 _price,
        uint256 _deliveryPeriod,
        uint256 _confirmPeriod
    ) {
        require(_price > 0, "Price must be positive");
        require(
            _deliveryPeriod > 0 && _confirmPeriod > 0,
            "Periods must be positive"
        );

        seller = msg.sender;
        itemName = _itemName;
        price = _price;
        deliveryPeriod = _deliveryPeriod;
        confirmPeriod = _confirmPeriod;
    }

    function buy() external payable returns (uint256 orderId) {
        require(msg.sender != seller, "Seller cannot buy");

        require(msg.value == price, "Wrong amount");

        orderId = orders.length;
        // v0.3 (gas): naujas užsakymas jau nulinis (state = Paid), todėl įrašomas tik pirkėjas
        Order storage order = orders.push();
        order.buyer = msg.sender;

        emit Purchased(orderId, msg.sender, msg.value);
    }

    function cancel(uint256 orderId) external orderExists(orderId) onlyBuyer(orderId) inState(orderId, State.Paid) {
        Order storage order = orders[orderId];
        order.state = State.Cancelled;

        (bool ok, ) = order.buyer.call{value: price}("");
        require(ok, "Transfer failed");

        emit OrderCancelled(orderId, order.buyer, price);
    }

    function confirmOrder(
        uint256 orderId,
        address _courier
    ) external onlySeller orderExists(orderId) inState(orderId, State.Paid) {
        Order storage order = orders[orderId];
        require(
            _courier != address(0) && _courier != seller && _courier != order.buyer,
            "Invalid courier"
        );
        order.courier = _courier;
        order.state = State.Confirmed;
        // v0.3 (gas): terminas lokaliame kintamajame, kad įvykiui nereikėtų jo vėl skaityti iš storage
        uint64 deadline = uint64(block.timestamp + deliveryPeriod);
        order.deliveryDeadline = deadline;
        emit OrderConfirmed(orderId, _courier, deadline);
    }

    function markDelivered(uint256 orderId) external orderExists(orderId) onlyCourier(orderId) inState(orderId, State.Confirmed) {
        Order storage order = orders[orderId];

        require(
            block.timestamp <= order.deliveryDeadline,
            "Delivery deadline passed."
        );

        order.state = State.Delivered;
        // v0.3 (gas): terminas lokaliame kintamajame, kad įvykiui nereikėtų jo vėl skaityti iš storage
        uint64 deadline = uint64(block.timestamp + confirmPeriod);
        order.confirmDeadline = deadline;
        emit Delivered(orderId, msg.sender, deadline);
    }

    function refundAfterDeadline(uint256 orderId) external orderExists(orderId) onlyBuyer(orderId) inState(orderId, State.Confirmed) {
        Order storage order = orders[orderId];
        require(
            block.timestamp > order.deliveryDeadline,
            "Delivery deadline not passed."
        );

        order.state = State.Refunded;
        (bool ok, ) = order.buyer.call{value: price}("");
        require(ok, "Transfer failed");

        emit Refunded(orderId, order.buyer, price);
    }

    function confirmReceived(uint256 orderId) external orderExists(orderId) onlyBuyer(orderId) inState(orderId, State.Delivered) {
        orders[orderId].state = State.Completed;
        emit Received(orderId, msg.sender);
    }

    function completeAfterTimeout(uint256 orderId)
        external
        onlySeller()
        orderExists(orderId)
        inState(orderId, State.Delivered)
    {
        Order storage order = orders[orderId];
        require(
            block.timestamp > order.confirmDeadline,
            "Confirm deadline not passed"
        );

        order.state = State.Completed;
        emit AutoCompleted(orderId, msg.sender);
    }

    function withdraw(uint256 orderId) external onlySeller orderExists(orderId) inState(orderId, State.Completed) {
        Order storage order = orders[orderId];
        
        require(!order.paidOut, "Already paid out");
        order.paidOut = true;

        (bool ok, ) = seller.call{value: price}("");
        require(ok, "Transfer failed");

        emit Withdrawn(orderId, seller, price);
    }

    function orderCount() external view returns (uint256) {
        return orders.length;
    }

    function getOrders() external view returns (Order[] memory) {
        return orders;
    }
}